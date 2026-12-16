import test from 'node:test';
import assert from 'node:assert/strict';
import { idParam } from '../src/middleware/idParam';

const run = (value: string) => {
  let status = 0;
  let body: any;
  let called = false;
  const res: any = { status(s: number) { status = s; return this; }, json(b: any) { body = b; return this; } };
  idParam({} as any, res, () => { called = true; }, value, 'id');
  return { status, body, called };
};

test('a 24-hex id passes through', () => {
  assert.equal(run('65a1b2c3d4e5f60718293a4b').called, true);
});

test('a malformed id answers 400 INVALID_ID and never reaches the handler', () => {
  for (const bad of ['abc', '65a1b2c3d4e5f60718293a4', '65a1b2c3d4e5f60718293a4bz', "1' OR '1'='1", '../etc']) {
    const r = run(bad);
    assert.equal(r.called, false, bad);
    assert.equal(r.status, 400, bad);
    assert.equal(r.body.error.code, 'INVALID_ID', bad);
  }
});
