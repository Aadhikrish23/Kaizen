// Starts a real local PostgreSQL (embedded-postgres) for development and tests. Usage: node scripts/dev-postgres.mjs [dataDir] [port]
// Prints DATABASE_URL on stdout once ready; stops cleanly (pg_ctl-style fast shutdown) on SIGINT/SIGTERM.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.argv[2] || '.pgdata');
const port = Number(process.argv[3] || 54329);
const password = process.env.KAIZEN_PG_PASSWORD || 'kaizen_dev';
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'kaizen',
  password,
  port,
  persistent: true,
  initdbFlags: ['--no-sync', '--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'shared_buffers=16MB', '-c', 'max_connections=30', '-c', 'work_mem=2MB', '-c', 'jit=off', '-c', 'timezone=UTC'],
  onLog: () => {},
  onError: (e) => console.error('[pg]', String(e)),
});
const fresh = !existsSync(path.join(dataDir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();
try { await pg.createDatabase('kaizen'); } catch { /* already exists */ }
console.log(`DATABASE_URL=postgresql://kaizen:${password}@localhost:${port}/kaizen`);
const stop = async () => { try { await pg.stop(); } finally { process.exit(0); } };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
