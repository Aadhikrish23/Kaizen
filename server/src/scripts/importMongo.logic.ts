/**
 * Pure conversion of Mongo documents (as written by the old Mongoose models) into PostgreSQL rows. No I/O.
 * The row shape comes from the Prisma schema itself, so the importer cannot drift from the database definition.
 */
import { Prisma } from '@prisma/client';
import { applyPlanDefaults } from '../features/workouts/plan.store';

export const IMPORT_ORDER = [
  'User', 'RefreshToken', 'Exercise', 'FoodItem', 'UserProgress', 'XpEvent', 'GoalHistory', 'UserInventory', 'MealLog', 'MeasurementLog',
  'Recipe', 'ReminderPrefs', 'WorkoutRoutine', 'SleepLog', 'WaterLog', 'WeightLog', 'WorkoutLog', 'UserWorkoutPlan', 'AdminAuditLog',
] as const;
export type ImportModel = (typeof IMPORT_ORDER)[number];

/** Default Mongoose collection names (lowercased, pluralised model names). */
export const COLLECTION_NAMES: Record<ImportModel, string> = {
  User: 'users', RefreshToken: 'refreshtokens', Exercise: 'exercises', FoodItem: 'fooditems', UserProgress: 'userprogresses',
  XpEvent: 'xpevents', GoalHistory: 'goalhistories', UserInventory: 'userinventories', MealLog: 'meallogs', MeasurementLog: 'measurementlogs',
  Recipe: 'recipes', ReminderPrefs: 'reminderprefs', WorkoutRoutine: 'workoutroutines', SleepLog: 'sleeplogs', WaterLog: 'waterlogs',
  WeightLog: 'weightlogs', WorkoutLog: 'workoutlogs', UserWorkoutPlan: 'userworkoutplans', AdminAuditLog: 'adminauditlogs',
};

export type SkipReason = 'orphan' | 'duplicate' | 'expired_or_revoked' | 'invalid';
export type Converted = { row: Record<string, unknown> } | { skip: SkipReason; detail?: string };

const isObjectIdLike = (v: any): boolean => v && typeof v === 'object' && (v._bsontype === 'ObjectId' || v._bsontype === 'ObjectID');
const isNumLike = (v: any): boolean => v && typeof v === 'object' && (v._bsontype === 'Decimal128' || v._bsontype === 'Long' || v._bsontype === 'Int32' || v._bsontype === 'Double');

/** ObjectId -> 24-hex string, Date -> ISO string, numeric BSON wrappers -> number; recursive, `undefined` dropped. */
export const toJsonValue = (v: any): any => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (isObjectIdLike(v)) return String(v.toHexString ? v.toHexString() : v);
  if (v instanceof Date) return v.toISOString();
  if (isNumLike(v)) return Number(v.toString());
  if (Array.isArray(v)) return v.map(toJsonValue).filter((x) => x !== undefined);
  if (typeof v === 'object') {
    const out: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === '__v') continue;
      const c = toJsonValue(x);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return v;
};

const str = (v: any): string | undefined => (v === undefined || v === null ? undefined : isObjectIdLike(v) ? String(v.toHexString()) : String(v));

const models = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
const scalarFields = (model: string) => models.get(model)!.fields.filter((f) => f.kind === 'scalar' || f.kind === 'enum');

/** The Mongo field a column is read from (a few legacy names differ). */
const SOURCE_FIELD: Record<string, Record<string, string>> = { RefreshToken: { userId: 'user' } };

/** Keys of a document that the importer has no column for (they would otherwise disappear without a word). */
export const unmappedFields = (model: ImportModel, doc: Record<string, unknown>): string[] => {
  const known = new Set(['_id', '__v', ...scalarFields(model).map((f) => SOURCE_FIELD[model]?.[f.name] ?? f.name)]);
  return Object.keys(doc).filter((k) => !known.has(k));
};

export const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);

/** Convert one document to a row of `model`; `userIds` is the set of imported user ids (for orphan detection). */
export const convertDocument = (model: ImportModel, doc: any, userIds: Set<string>, now = new Date()): Converted => {
  const row: Record<string, unknown> = {};
  const id = str(doc._id);
  if (!id) return { skip: 'invalid', detail: 'no _id' };
  row.id = id;

  for (const f of scalarFields(model)) {
    if (f.name === 'id' || f.name === 'workspaceId') continue; // workspace_id is filled by the database from the owner
    const raw = doc[SOURCE_FIELD[model]?.[f.name] ?? f.name];
    if (raw === undefined) continue; // absent: the column default applies
    if (raw === null) { if (!f.isRequired) row[f.name] = f.type === 'Json' ? Prisma.DbNull : null; continue; }
    switch (f.type) {
      case 'String': row[f.name] = f.isList ? (Array.isArray(raw) ? raw.map((x) => str(x) ?? '') : []) : str(raw); break;
      case 'Float': case 'Int': row[f.name] = Number(raw); break;
      case 'Boolean': row[f.name] = Boolean(raw); break;
      case 'DateTime': { const d = raw instanceof Date ? raw : new Date(raw); if (!Number.isNaN(d.getTime())) row[f.name] = d; break; }
      case 'Json': row[f.name] = toJsonValue(raw); break;
      default: row[f.name] = raw;
    }
  }
  if (models.get(model)!.fields.some((f) => f.name === 'updatedAt') && row.updatedAt === undefined) row.updatedAt = row.createdAt ?? now;

  // Model-specific normalisation
  if (model === 'User') {
    const email = String(row.email ?? '').trim().toLowerCase();
    if (!email || !row.passwordHash) return { skip: 'invalid', detail: 'user without email or password hash' };
    row.email = email;
    if (row.isActive === undefined) row.isActive = true; // legacy users have no field and count as active
    if (typeof row.name === 'string') row.name = row.name.trim();
  }
  if (model === 'UserWorkoutPlan') {
    const plan = applyPlanDefaults({ preferences: row.preferences, schedule: row.schedule ?? [], dailyAdaptations: row.dailyAdaptations ?? [] });
    row.preferences = plan.preferences; row.schedule = plan.schedule; row.dailyAdaptations = plan.dailyAdaptations;
  }
  if (model === 'RefreshToken') {
    const exp = row.expiresAt as Date | undefined;
    if (row.revokedAt || !exp || exp.getTime() <= now.getTime()) return { skip: 'expired_or_revoked' };
  }

  // Ownership: every user-owned row needs an existing user (NOT NULL + foreign key). Global exercises/foods have none.
  const ownerField = model === 'AdminAuditLog' ? null : 'userId';
  if (ownerField && models.get(model)!.fields.some((f) => f.name === 'userId')) {
    const owner = row.userId as string | null | undefined;
    const optional = !models.get(model)!.fields.find((f) => f.name === 'userId')!.isRequired;
    if (!owner) { if (!optional) return { skip: 'orphan', detail: 'no userId' }; }
    else if (!userIds.has(owner)) return { skip: 'orphan', detail: `unknown user ${owner}` };
  }
  return { row };
};

/** Unique constraints of a model as column-name lists (compound unique + single unique fields). NULL-containing keys never collide. */
export const uniqueKeys = (model: ImportModel): string[][] => {
  const m = models.get(model)!;
  const keys = m.uniqueFields.map((u) => [...u]);
  for (const f of m.fields) if (f.isUnique && !f.isId) keys.push([f.name]);
  return keys;
};

export const keyOf = (row: Record<string, unknown>, cols: string[]): string | null => {
  const parts = cols.map((c) => row[c]);
  if (parts.some((p) => p === undefined || p === null)) return null;
  return JSON.stringify(parts);
};

/** Keep the newest row per unique key (by updatedAt/createdAt); everything else is reported as a duplicate. */
export const dedupe = (model: ImportModel, rows: Array<Record<string, unknown>>): { kept: Array<Record<string, unknown>>; dropped: number } => {
  const keys = uniqueKeys(model);
  if (!keys.length) return { kept: rows, dropped: 0 };
  const stamp = (r: Record<string, unknown>) => ((r.updatedAt ?? r.createdAt) as Date | undefined)?.getTime() ?? 0;
  const order = [...rows].sort((a, b) => stamp(b) - stamp(a) || String(b.id).localeCompare(String(a.id)));
  const seen = keys.map(() => new Set<string>());
  const kept = new Set<Record<string, unknown>>();
  for (const r of order) {
    const ks = keys.map((cols) => keyOf(r, cols));
    if (ks.some((k, i) => k !== null && seen[i].has(k))) continue;
    ks.forEach((k, i) => k !== null && seen[i].add(k));
    kept.add(r);
  }
  return { kept: rows.filter((r) => kept.has(r)), dropped: rows.length - kept.size };
};
