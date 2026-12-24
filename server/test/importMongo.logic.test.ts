import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { convertDocument, dedupe, toJsonValue, COLLECTION_NAMES, IMPORT_ORDER } from '../src/scripts/importMongo.logic';

const U = new ObjectId();
const users = new Set([String(U)]);

test('toJsonValue turns ObjectIds into hex strings and Dates into ISO strings, recursively', () => {
  const id = new ObjectId();
  assert.deepEqual(toJsonValue({ a: id, b: [id, { c: new Date('2026-01-01T00:00:00Z') }], d: undefined, __v: 3 }), { a: String(id), b: [String(id), { c: '2026-01-01T00:00:00.000Z' }] });
});

test('every model has a collection name and the import order covers all of them once', () => {
  assert.equal(new Set(IMPORT_ORDER).size, IMPORT_ORDER.length);
  assert.deepEqual(Object.keys(COLLECTION_NAMES).sort(), [...IMPORT_ORDER].sort());
});

test('a user-owned document without an existing user is skipped as an orphan, never imported', () => {
  assert.deepEqual(convertDocument('WaterLog', { _id: new ObjectId(), amount: 1, time: 't', date: 'd' }, users), { skip: 'orphan', detail: 'no userId' });
  const r: any = convertDocument('WaterLog', { _id: new ObjectId(), userId: new ObjectId(), amount: 1, time: 't', date: 'd' }, users);
  assert.equal(r.skip, 'orphan');
  const ok: any = convertDocument('WaterLog', { _id: new ObjectId(), userId: U, amount: 250, time: 't', date: 'd' }, users);
  assert.equal(ok.row.userId, String(U));
  assert.equal(ok.row.amount, 250);
});

test('global exercises and foods (no owner) are kept; refresh tokens that are expired or revoked are skipped', () => {
  assert.ok('row' in convertDocument('Exercise', { _id: new ObjectId(), name: 'Squat', targetMuscle: 'legs' }, users));
  const future = new Date(Date.now() + 1e9);
  assert.ok('row' in convertDocument('RefreshToken', { _id: new ObjectId(), tokenHash: 'h', user: U, expiresAt: future }, users));
  assert.deepEqual(convertDocument('RefreshToken', { _id: new ObjectId(), tokenHash: 'h', user: U, expiresAt: new Date(0) }, users), { skip: 'expired_or_revoked' });
  assert.deepEqual(convertDocument('RefreshToken', { _id: new ObjectId(), tokenHash: 'h', user: U, expiresAt: future, revokedAt: new Date() }, users), { skip: 'expired_or_revoked' });
});

test('users: email is lower-cased, legacy missing isActive means active, unknown fields are ignored', () => {
  const r: any = convertDocument('User', { _id: new ObjectId(), email: ' A@B.C ', passwordHash: 'x', name: 'N', something: 1, __v: 2 }, users);
  assert.equal(r.row.email, 'a@b.c');
  assert.equal(r.row.isActive, true);
  assert.equal(r.row.something, undefined);
  assert.equal(convertDocument('User', { _id: new ObjectId(), email: 'a@b.c', name: 'N' }, users).hasOwnProperty('skip'), true); // no password hash
});

test('dedupe keeps the newest row per unique key; rows with a NULL key part never collide', () => {
  const mk = (id: string, date: string, hour: number) => ({ id, userId: 'u', date, updatedAt: new Date(2026, 0, 1, hour) });
  const { kept, dropped } = dedupe('WeightLog', [mk('a', 'd1', 9), mk('b', 'd1', 12), mk('c', 'd2', 9)]);
  assert.equal(dropped, 1);
  assert.deepEqual(kept.map((r) => r.id), ['b', 'c']);
  const nulls = dedupe('WaterLog', [{ id: '1', userId: 'u', clientRequestId: null, updatedAt: new Date() }, { id: '2', userId: 'u', clientRequestId: null, updatedAt: new Date() }]);
  assert.equal(nulls.dropped, 0);
});
