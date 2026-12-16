/**
 * One-time importer: copies an existing Kaizen MongoDB database into PostgreSQL (schema "kaizen").
 *
 *   npm run import:mongo -- --from mongodb://localhost:27017/kaizen_db --dry-run     (rehearsal: rolls everything back)
 *   npm run import:mongo -- --from mongodb://localhost:27017/kaizen_db               (real run)
 *
 * Safety:
 *  - The Mongo side is only ever READ (find / count / list). Nothing in it is changed or deleted. Take a backup anyway.
 *  - The target must be empty (no users yet). The whole import is ONE transaction: any failure, any count mismatch
 *    or any checksum mismatch rolls everything back and leaves PostgreSQL empty.
 *  - Ids are kept (same 24-hex strings), so API links, tokens and clients keep working.
 *  - Rows that cannot exist in the new schema are skipped and reported, never silently dropped: orphans without a
 *    user, duplicates of a unique key (newest kept), expired or revoked refresh tokens.
 */
import dotenv from 'dotenv';
import { writeFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { COLLECTION_NAMES, IMPORT_ORDER, ImportModel, convertDocument, dedupe, lowerFirst, unmappedFields } from './importMongo.logic';

dotenv.config();

interface CollectionReport {
  source: number;
  inserted: number;
  skipped: { orphan: number; duplicate: number; expired_or_revoked: number; invalid: number };
  examples: string[];
  /** Fields present in the documents that have no column in PostgreSQL, with the number of documents carrying each. */
  unmappedFields: Record<string, number>;
}
export interface ImportReport {
  dryRun: boolean;
  startedAt: string;
  collections: Record<string, CollectionReport>;
  workspaces: number;
  ignoredCollections: string[];
  checksums: Record<string, { converted: number; database: number }>;
  ok: boolean;
}

class RollbackForDryRun extends Error {}

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);
const CHUNK = 500;

const sum = (rows: Array<Record<string, unknown>>, col: string) => rows.reduce((s, r) => s + (Number(r[col]) || 0), 0);
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

export const runImport = async (uri: string, opts: { dryRun: boolean; allowSkips?: boolean }): Promise<ImportReport> => {
  if (!/^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(uri)) throw new Error('The --from URI has no database name. Add it explicitly, e.g. mongodb://localhost:27017/kaizen_db');
  const report: ImportReport = { dryRun: opts.dryRun, startedAt: new Date().toISOString(), collections: {}, workspaces: 0, ignoredCollections: [], checksums: {}, ok: false };
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  try {
    const db = client.db(); // database name comes from the URI
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    if (!existing.has('users') || (await db.collection('users').countDocuments()) === 0) {
      throw new Error(`MongoDB database "${db.databaseName}" has no users. Check the database name in --from; nothing was imported.`);
    }
    const known = new Set(Object.values(COLLECTION_NAMES));
    report.ignoredCollections = [...existing].filter((n) => !known.has(n) && !n.startsWith('system.'));

    if ((await prisma.user.count()) > 0 || (await prisma.workspace.count()) > 0) {
      throw new Error('The PostgreSQL database already has users. The importer only runs into an empty database (it will not merge).');
    }

    // Read everything first (read-only) and convert, so a bad document is found before anything is written.
    const userIds = new Set<string>();
    const converted: Partial<Record<ImportModel, Array<Record<string, unknown>>>> = {};
    for (const model of IMPORT_ORDER) {
      const name = COLLECTION_NAMES[model];
      const docs = existing.has(name) ? await db.collection(name).find({}).toArray() : [];
      const rep: CollectionReport = { source: docs.length, inserted: 0, skipped: { orphan: 0, duplicate: 0, expired_or_revoked: 0, invalid: 0 }, examples: [], unmappedFields: {} };
      const rows: Array<Record<string, unknown>> = [];
      for (const doc of docs) {
        for (const k of unmappedFields(model, doc)) rep.unmappedFields[k] = (rep.unmappedFields[k] ?? 0) + 1;
        const c = convertDocument(model, doc, userIds);
        if ('skip' in c) {
          rep.skipped[c.skip]++;
          if (rep.examples.length < 5) rep.examples.push(`${c.skip}: ${String(doc._id)}${c.detail ? ` (${c.detail})` : ''}`);
        } else rows.push(c.row);
      }
      const { kept, dropped } = dedupe(model, rows);
      rep.skipped.duplicate += dropped;
      if (dropped && rep.examples.length < 5) rep.examples.push(`duplicate: ${dropped} rows share a unique key with a newer row`);
      if (model === 'User') kept.forEach((r) => userIds.add(String(r.id)));
      converted[model] = kept;
      rep.inserted = kept.length;
      if (rep.inserted + Object.values(rep.skipped).reduce((a, b) => a + b, 0) !== rep.source) throw new Error(`${model}: converted + skipped does not add up to the source count`);
      report.collections[model] = rep;
    }

    const leftBehind = Object.entries(report.collections)
      .map(([m, r]) => ({ m, n: r.skipped.orphan + r.skipped.duplicate + r.skipped.invalid, examples: r.examples }))
      .filter((x) => x.n > 0);
    if (!opts.dryRun && !opts.allowSkips && leftBehind.length) {
      const lines = leftBehind.map((x) => `  ${x.m}: ${x.n} rows\n${x.examples.map((e) => `    ${e}`).join('\n')}`);
      throw new Error(`These rows would NOT be imported (orphans, duplicates or invalid documents; a skipped user also skips all of their data):\n${lines.join('\n')}\nRun with --dry-run to inspect them. If leaving them behind is fine, run again with --allow-skips.`);
    }

    try {
      await prisma.$transaction(
        async (tx) => {
          const users = converted.User!;
          await tx.user.createMany({ data: users as any });
          await tx.workspace.createMany({ data: users.map((u) => ({ id: String(u.id), name: `${String(u.name)}'s workspace`, ownerId: String(u.id) })) });
          report.workspaces = users.length;
          for (const model of IMPORT_ORDER) {
            if (model === 'User') continue;
            const rows = converted[model]!;
            for (let i = 0; i < rows.length; i += CHUNK) await (tx as any)[lowerFirst(model)].createMany({ data: rows.slice(i, i + CHUNK) });
          }

          // Verify before committing: counts per table, then sums of the key numbers.
          for (const model of IMPORT_ORDER) {
            const n = await (tx as any)[lowerFirst(model)].count();
            if (n !== report.collections[model].inserted) throw new Error(`${model}: ${n} rows in PostgreSQL, expected ${report.collections[model].inserted}`);
          }
          if ((await tx.workspace.count()) !== users.length) throw new Error('workspace count mismatch');
          const checks: Array<[string, number, Promise<number>]> = [
            ['mealLog.calories', sum(converted.MealLog!, 'calories'), tx.mealLog.aggregate({ _sum: { calories: true } }).then((a) => a._sum.calories ?? 0)],
            ['waterLog.amount', sum(converted.WaterLog!, 'amount'), tx.waterLog.aggregate({ _sum: { amount: true } }).then((a) => a._sum.amount ?? 0)],
            ['weightLog.weight', sum(converted.WeightLog!, 'weight'), tx.weightLog.aggregate({ _sum: { weight: true } }).then((a) => a._sum.weight ?? 0)],
            ['workoutLog.totalVolumeKg', sum(converted.WorkoutLog!, 'totalVolumeKg'), tx.workoutLog.aggregate({ _sum: { totalVolumeKg: true } }).then((a) => a._sum.totalVolumeKg ?? 0)],
            ['xpEvent.xp', sum(converted.XpEvent!, 'xp'), tx.xpEvent.aggregate({ _sum: { xp: true } }).then((a) => a._sum.xp ?? 0)],
          ];
          for (const [name, expected, actual] of checks) {
            const database = await actual;
            report.checksums[name] = { converted: expected, database };
            if (!close(expected, database)) throw new Error(`checksum ${name}: converted ${expected}, database ${database}`);
          }
          if (opts.dryRun) throw new RollbackForDryRun();
        },
        { timeout: 30 * 60 * 1000, maxWait: 60 * 1000 }
      );
      report.ok = true;
    } catch (err) {
      if (err instanceof RollbackForDryRun) report.ok = true; // everything checked out, then rolled back on purpose
      else throw err;
    }
    return report;
  } finally {
    await client.close();
  }
};

const main = async () => {
  const uri = arg('from') || process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error('Usage: npm run import:mongo -- --from <mongodb-uri> [--dry-run] [--allow-skips] [--report report.json]');
    process.exit(1);
  }
  const dryRun = flag('dry-run');
  console.log(`[import] ${dryRun ? 'DRY RUN (rolled back at the end)' : 'REAL RUN'}: reading MongoDB read-only, writing PostgreSQL schema "kaizen"`);
  const report = await runImport(uri, { dryRun, allowSkips: flag('allow-skips') });
  console.log('\nCollection            source  inserted  orphan  duplicate  expired  invalid');
  for (const [m, r] of Object.entries(report.collections)) {
    console.log(`${m.padEnd(20)} ${String(r.source).padStart(7)} ${String(r.inserted).padStart(9)} ${String(r.skipped.orphan).padStart(7)} ${String(r.skipped.duplicate).padStart(10)} ${String(r.skipped.expired_or_revoked).padStart(8)} ${String(r.skipped.invalid).padStart(8)}`);
  }
  for (const [m, r] of Object.entries(report.collections)) for (const e of r.examples) console.log(`  ${m}: ${e}`);
  for (const [m, r] of Object.entries(report.collections)) {
    const fields = Object.entries(r.unmappedFields);
    if (fields.length) console.log(`  ${m}: fields with no column (not imported): ${fields.map(([k, n]) => `${k} (${n})`).join(', ')}`);
  }
  if (report.ignoredCollections.length) console.log(`\nIgnored (not Kaizen collections): ${report.ignoredCollections.join(', ')}`);
  console.log('\nChecksums (converted vs database):');
  for (const [k, v] of Object.entries(report.checksums)) console.log(`  ${k}: ${v.converted} / ${v.database}`);
  const out = arg('report');
  if (out) writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(report.ok ? (dryRun ? '\nDRY RUN OK: nothing was written.' : '\nIMPORT COMPLETE. The old MongoDB data was not touched.') : '\nIMPORT FAILED.');
  await prisma.$disconnect();
  process.exit(report.ok ? 0 : 1);
};

if (require.main === module) {
  main().catch(async (err) => {
    console.error('[import] failed, nothing was written:', err instanceof Error ? err.message : err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
}

export { Prisma };
