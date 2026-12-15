// Integration tests on a REAL PostgreSQL (DATABASE_URL). They cover what the Mongo -> Postgres port relies on at the
// database level: atomic registration, single-use refresh tokens under concurrency, idempotent creates, unique
// constraints, workspace defaults, cascades, literal search and row locks. Run with `npm run test:integration`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, disconnectDb } from '../../src/config/prisma';
import * as authService from '../../src/features/auth/auth.service';
import { consumeRefreshToken, refreshTokenStore, hashToken } from '../../src/features/auth/refreshTokenUtils';
import * as waterService from '../../src/features/water/water.service';
import * as weightService from '../../src/features/weight/weight.service';
import * as inventoryService from '../../src/features/inventory/inventory.service';
import * as gamification from '../../src/features/gamification/gamification.service';
import { globalSearch } from '../../src/features/search/search.service';
import { deleteOwned } from '../../src/utils/ownedOps';
import { isUniqueViolation } from '../../src/config/prisma';

const skip = !process.env.DATABASE_URL && 'DATABASE_URL not set (run npm run test:integration)';
const RUN = Date.now().toString(36);
const created: string[] = [];

const register = async (label: string) => {
  const res: any = await authService.register({ name: `Test ${label}`, email: `it_${RUN}_${label}@example.com`, password: 'integration-pass-1' });
  created.push(res.user.id);
  return res as { user: { id: string }; accessToken: string; refreshToken: string };
};

test.after(async () => {
  if (skip) return;
  await prisma.user.deleteMany({ where: { id: { in: created } } });
  await prisma.workspace.deleteMany({ where: { id: { in: created } } });
  await prisma.foodItem.deleteMany({ where: { name: { startsWith: `it_${RUN}` } } });
  await disconnectDb();
});

test('register creates the user and its personal workspace together; ids are 24-hex strings', { skip }, async () => {
  const { user } = await register('reg');
  assert.match(user.id, /^[0-9a-f]{24}$/);
  const ws = await prisma.workspace.findUnique({ where: { id: user.id } });
  assert.equal(ws?.ownerId, user.id);
});

test('parallel registrations with the same email: exactly one wins, the rest get USER_EXISTS, no orphan workspace', { skip }, async () => {
  const email = `it_${RUN}_race@example.com`;
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => authService.register({ name: 'Racer', email, password: 'integration-pass-1' })));
  const ok = results.filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
  const bad = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  assert.equal(ok.length, 1);
  assert.ok(bad.every((r) => r.reason?.code === 'USER_EXISTS'), bad.map((r) => r.reason?.message).join('; '));
  created.push(ok[0].value.user.id);
  const users = await prisma.user.count({ where: { email } });
  assert.equal(users, 1);
  assert.equal(await prisma.workspace.count({ where: { ownerId: ok[0].value.user.id } }), 1);
});

test('email lookup is case-insensitive at the service level (Mongo lowercased emails)', { skip }, async () => {
  const { user } = await register('case');
  const login: any = await authService.login({ email: `IT_${RUN}_CASE@Example.com`, password: 'integration-pass-1' });
  assert.equal(login.user.id, user.id);
});

test('a refresh token is single-use even when 10 requests race for it', { skip }, async () => {
  const { refreshToken } = await register('refresh');
  const winners = (await Promise.all(Array.from({ length: 10 }, () => consumeRefreshToken(refreshTokenStore, refreshToken)))).filter(Boolean);
  assert.equal(winners.length, 1);
  assert.equal(await prisma.refreshToken.count({ where: { tokenHash: hashToken(refreshToken) } }), 0);
});

test('refresh() rotates: the old token stops working, a new one is issued', { skip }, async () => {
  const { refreshToken } = await register('rotate');
  const next: any = await authService.refresh(refreshToken);
  assert.ok(next.refreshToken && next.refreshToken !== refreshToken);
  await assert.rejects(authService.refresh(refreshToken), (e: any) => e.code === 'INVALID_TOKEN');
});

test('workspace_id is filled from the owner by the database when omitted; ids default in the database', { skip }, async () => {
  const { user } = await register('ws');
  const log = await prisma.waterLog.create({ data: { userId: user.id, amount: 250, time: '08:00 AM', date: '2026-01-01' } });
  assert.equal(log.workspaceId, user.id);
  assert.match(log.id, /^[0-9a-f]{24}$/);
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`INSERT INTO kaizen.water_logs (user_id, amount, time, date, updated_at) VALUES (${user.id}, 1, 'x', '2026-01-02', now()) RETURNING id`;
  assert.match(rows[0].id, /^[0-9a-f]{24}$/);
});

test('idempotent create: 8 parallel replays of one clientRequestId store exactly one row', { skip }, async () => {
  const { user } = await register('idem');
  const clientRequestId = `req-${RUN}-0001`;
  const docs = await Promise.all(Array.from({ length: 8 }, () => waterService.createLog({ amount: 300, time: '09:00 AM', date: '2026-01-03', userId: user.id, clientRequestId })));
  assert.equal(await prisma.waterLog.count({ where: { userId: user.id, clientRequestId } }), 1);
  assert.equal(new Set(docs.map((d: any) => d._id)).size, 1);
});

test('rows without a clientRequestId never collide (NULLs are distinct)', { skip }, async () => {
  const { user } = await register('nullreq');
  await waterService.createLog({ amount: 100, time: 'a', date: '2026-01-04', userId: user.id });
  await waterService.createLog({ amount: 100, time: 'b', date: '2026-01-04', userId: user.id });
  assert.equal(await prisma.waterLog.count({ where: { userId: user.id } }), 2);
});

test('weight upsert: concurrent writes for one day leave one row (unique user+date)', { skip }, async () => {
  const { user } = await register('weight');
  await Promise.all([70, 71, 72, 73].map((w) => weightService.upsertLog({ weight: w, date: '2026-01-05', userId: user.id })));
  assert.equal(await prisma.weightLog.count({ where: { userId: user.id } }), 1);
});

test('unique violations are recognised as such', { skip }, async () => {
  const { user } = await register('uniq');
  await prisma.measurementLog.create({ data: { userId: user.id, date: '2026-01-06' } });
  await assert.rejects(prisma.measurementLog.create({ data: { userId: user.id, date: '2026-01-06' } }), (e: any) => isUniqueViolation(e));
});

test('inventory: 6 concurrent working-weight writes under the row lock all survive', { skip }, async () => {
  const { user } = await register('inv');
  await inventoryService.getUserInventory(user.id);
  const names = ['Bench Press', 'Squat', 'Deadlift', 'Row', 'Curl', 'Press'];
  await Promise.all(names.map((n, i) => inventoryService.recordWorkingWeight(user.id, { exerciseName: n, currentWeightKg: 20 + i, date: '2026-01-07' })));
  const inv = await inventoryService.getUserInventory(user.id);
  assert.deepEqual(inv.workingWeights.map((w) => w.exerciseName).sort(), [...names].sort());
});

test('gamification: parallel awards cannot double-unlock an achievement or double-count XP', { skip }, async () => {
  const { user } = await register('xp');
  const today = new Date().toISOString().slice(0, 10);
  await Promise.all(Array.from({ length: 6 }, () => gamification.awardActivity(user.id, 'weight', today)));
  await Promise.all(Array.from({ length: 4 }, () => gamification.recomputeProgress(user.id)));
  assert.equal(await prisma.xpEvent.count({ where: { userId: user.id, type: 'weight' } }), 1);
  const p = await prisma.userProgress.findUnique({ where: { userId: user.id } });
  const keys = (p!.achievements as Array<{ key: string }>).map((a) => a.key);
  assert.equal(new Set(keys).size, keys.length, `duplicate achievements: ${keys.join(',')}`);
  const view: any = await gamification.getGamification(user.id);
  assert.ok(view.progress.xp > 0);
});

test('search matches % and _ literally, never as wildcards, and stays inside the caller\'s scope', { skip }, async () => {
  const a = await register('searchA');
  const b = await register('searchB');
  await prisma.foodItem.createMany({
    data: [
      { name: `it_${RUN} 100% juice`, servingSize: '1', calories: 1, protein: 0, carbs: 0, fat: 0 },
      { name: `it_${RUN} plain water`, servingSize: '1', calories: 0, protein: 0, carbs: 0, fat: 0 },
      { name: `it_${RUN} a_b mix`, servingSize: '1', calories: 1, protein: 0, carbs: 0, fat: 0 },
      { name: `it_${RUN} axb mix`, servingSize: '1', calories: 1, protein: 0, carbs: 0, fat: 0 },
      { name: `it_${RUN} secret custom`, servingSize: '1', calories: 1, protein: 0, carbs: 0, fat: 0, isCustom: true, userId: b.user.id },
    ],
  });
  const names = async (q: string, uid = a.user.id) => (await globalSearch(uid, q)).foods.map((f) => f.name).filter((n) => n.startsWith(`it_${RUN}`)).sort();
  assert.deepEqual(await names('0%'), [`it_${RUN} 100% juice`]); // a literal percent sign, not "0 followed by anything"
  assert.deepEqual(await names('%%'), []); // two percent signs in a row exist in no name (the search needs 2+ characters)
  assert.deepEqual(await names('a_b'), [`it_${RUN} a_b mix`]); // not "axb"
  assert.deepEqual(await names('__'), []); // underscores are not "any two characters"
  assert.deepEqual(await names('secret custom'), []); // another user's custom food is invisible
  assert.deepEqual(await names('secret custom', b.user.id), [`it_${RUN} secret custom`]);
  assert.deepEqual(await names('IT_' + RUN + ' PLAIN'), [`it_${RUN} plain water`]); // case-insensitive
});

test('ownership: a user cannot delete another user\'s row by id', { skip }, async () => {
  const a = await register('ownA');
  const b = await register('ownB');
  const log = await prisma.waterLog.create({ data: { userId: a.user.id, amount: 5, time: 't', date: '2026-01-08' } });
  assert.equal(await deleteOwned(prisma.waterLog, { id: log.id, userId: b.user.id }), null);
  assert.ok(await prisma.waterLog.findUnique({ where: { id: log.id } }));
  assert.ok(await deleteOwned(prisma.waterLog, { id: log.id, userId: a.user.id }));
});

test('deleting a user removes all of their data in one step (foreign keys cascade)', { skip }, async () => {
  const { user } = await register('cascade');
  await prisma.waterLog.create({ data: { userId: user.id, amount: 5, time: 't', date: '2026-01-09' } });
  await prisma.userInventory.create({ data: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
  assert.equal(await prisma.refreshToken.count({ where: { userId: user.id } }), 0);
  assert.equal(await prisma.waterLog.count({ where: { userId: user.id } }), 0);
  assert.equal(await prisma.userInventory.count({ where: { userId: user.id } }), 0);
});

test('timestamps round-trip as the same instant and the session time zone is UTC', { skip }, async () => {
  const { user } = await register('tz');
  const at = new Date('2026-03-08T01:30:00.000Z');
  const row = await prisma.refreshToken.create({ data: { tokenHash: `h_${RUN}`, userId: user.id, expiresAt: at } });
  const back = await prisma.refreshToken.findUnique({ where: { id: row.id } });
  assert.equal(back!.expiresAt.toISOString(), at.toISOString());
  const [{ tz }] = await prisma.$queryRaw<Array<{ tz: string }>>`SELECT current_setting('TimeZone') AS tz`;
  assert.equal(tz, 'UTC');
});
