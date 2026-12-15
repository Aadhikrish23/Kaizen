// Runs the integration tests on a real PostgreSQL. Uses DATABASE_URL when set (CI service container), otherwise starts a
// throwaway embedded Postgres in a temp folder, applies the migrations, runs the tests and always stops Postgres cleanly.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Everything runs through node directly (no shell), so paths with spaces such as C:\\Program Files work.
const run = (args, env) => spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, ...env } });

let pg = null;
let dir = null;
let url = process.env.DATABASE_URL;
if (!url) {
  dir = mkdtempSync(path.join(tmpdir(), 'kaizen-it-'));
  const port = String(55000 + Math.floor(Math.random() * 900));
  pg = spawn(process.execPath, [path.resolve('scripts/dev-postgres.mjs'), path.join(dir, 'data'), port], { stdio: ['ignore', 'pipe', 'inherit'] });
  url = await new Promise((resolve, reject) => {
    let out = '';
    pg.stdout.on('data', (d) => { out += d; const m = out.match(/DATABASE_URL=(\S+)/); if (m) resolve(m[1]); });
    pg.on('exit', (c) => reject(new Error(`embedded postgres exited early (${c})`)));
    setTimeout(() => reject(new Error('embedded postgres did not start in 120 s')), 120000);
  });
}
let code = 1;
try {
  const env = { DATABASE_URL: url };
  const mig = run([path.resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], env);
  if (mig.status !== 0) throw new Error('migrate deploy failed');
  const res = run(['-r', 'ts-node/register/transpile-only', '--test', 'test/integration/postgres.test.ts'], env);
  code = res.status ?? 1;
} finally {
  if (pg) {
    pg.kill('SIGINT');
    await new Promise((r) => { pg.on('exit', r); setTimeout(r, 15000); });
    rmSync(dir, { recursive: true, force: true });
  }
}
process.exit(code);
