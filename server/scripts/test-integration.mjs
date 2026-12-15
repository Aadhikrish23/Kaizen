// Runs the integration tests on a real PostgreSQL (and, when a mongod binary is available, a real throwaway MongoDB for the
// importer rehearsal). Uses DATABASE_URL when set (CI service container), otherwise starts a throwaway embedded Postgres in a
// temp folder. Everything it starts is stopped cleanly and deleted at the end.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { MongoClient } = require('mongodb');

// Everything runs through node directly (no shell), so paths with spaces such as C:\Program Files work.
const run = (args, env) => spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } });
const freePort = () => 55000 + Math.floor(Math.random() * 900);

const findMongod = () => {
  if (process.env.MONGOD_PATH && existsSync(process.env.MONGOD_PATH)) return process.env.MONGOD_PATH;
  const exe = process.platform === 'win32' ? 'mongod.exe' : 'mongod';
  for (const dir of (process.env.PATH || '').split(path.delimiter)) if (dir && existsSync(path.join(dir, exe))) return path.join(dir, exe);
  const root = 'C:/Program Files/MongoDB/Server';
  if (process.platform === 'win32' && existsSync(root)) {
    for (const v of readdirSync(root).sort().reverse()) { const p = path.join(root, v, 'bin', exe); if (existsSync(p)) return p; }
  }
  return null;
};

const tmp = mkdtempSync(path.join(tmpdir(), 'kaizen-it-'));
let pg = null;
let mongod = null;
let mongoUrl = process.env.MONGO_TEST_URI || '';
let adminUrl = '';
let code = 1;
try {
  let url = process.env.DATABASE_URL;
  if (!url) {
    const port = String(freePort());
    pg = spawn(process.execPath, [path.resolve('scripts/dev-postgres.mjs'), path.join(tmp, 'pg'), port], { stdio: ['ignore', 'pipe', 'inherit'] });
    url = await new Promise((resolve, reject) => {
      let out = '';
      pg.stdout.on('data', (d) => { out += d; const m = out.match(/DATABASE_URL=(\S+)/); if (m) resolve(m[1]); });
      pg.on('exit', (c) => reject(new Error(`embedded postgres exited early (${c})`)));
      setTimeout(() => reject(new Error('embedded postgres did not start in 120 s')), 120000);
    });
  }

  if (!mongoUrl) {
    const bin = findMongod();
    if (bin) {
      const port = freePort() + 1000;
      mkdirSync(path.join(tmp, 'mongo'));
      mongod = spawn(bin, ['--dbpath', path.join(tmp, 'mongo'), '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'ignore' });
      mongoUrl = `mongodb://127.0.0.1:${port}/`;
      for (let i = 0; i < 60; i++) {
        try { const c = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 500 }); await c.connect(); await c.close(); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
      }
    } else console.log('[integration] no mongod found: the importer rehearsal will be skipped (set MONGOD_PATH to enable it)');
  }

  const prismaCli = path.resolve('node_modules/prisma/build/index.js');
  const migrate = (databaseUrl) => run([prismaCli, 'migrate', 'deploy'], { DATABASE_URL: databaseUrl });
  if (migrate(url).status !== 0) throw new Error('migrate deploy failed');
  const tsnode = ['-r', 'ts-node/register/transpile-only', '--test'];
  let status = run([...tsnode, 'test/integration/postgres.test.ts', 'test/integration/services.test.ts'], { DATABASE_URL: url }).status ?? 1;

  // The importer needs an EMPTY database of its own
  const importDb = `kaizen_import_${Date.now().toString(36)}`;
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${importDb}`);
  await admin.end();
  const importUrl = url.replace(/\/[^/?]+(\?|$)/, `/${importDb}$1`);
  if (migrate(importUrl).status !== 0) throw new Error('migrate deploy (import database) failed');
  const s2 = run([...tsnode, 'test/integration/importMongo.test.ts'], { DATABASE_URL: importUrl, MONGO_TEST_URI: mongoUrl }).status ?? 1;
  status = status || s2;
  adminUrl = url;
  code = status;
} finally {
  if (mongod && mongoUrl) {
    try { const c = new MongoClient(mongoUrl); await c.connect(); try { await c.db('admin').command({ shutdown: 1, force: true }); } catch { /* the connection drops on shutdown */ } await c.close().catch(() => {}); } catch { mongod.kill(); }
    await new Promise((r) => { mongod.on('exit', r); setTimeout(() => { mongod.kill(); r(); }, 15000); });
  }
  if (pg) {
    pg.kill('SIGINT');
    await new Promise((r) => { pg.on('exit', r); setTimeout(r, 15000); });
  }
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(code);
