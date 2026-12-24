import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeLike, containsLiteral } from '../src/utils/likeMatch';
import { queryGuard } from '../src/middleware/queryGuard';

test('escapeLike escapes the LIKE wildcards and the escape character itself', () => {
  assert.equal(escapeLike('100%'), '100\\%');
  assert.equal(escapeLike('a_b'), 'a\\_b');
  assert.equal(escapeLike('back\\slash'), 'back\\\\slash');
  assert.equal(escapeLike('plain text'), 'plain text');
  assert.equal(escapeLike('.*(a+)+$'), '.*(a+)+$'); // regex syntax is not special in LIKE
});

test('containsLiteral is a case-insensitive substring match on the escaped text', () => {
  assert.deepEqual(containsLiteral('Oats_%'), { contains: 'Oats\\_\\%', mode: 'insensitive' });
});

test('queryGuard rejects object and array query values, accepts plain strings', () => {
  const call = (query: any) => { let arg: any = 'unset'; queryGuard({ query } as any, {} as any, (e?: any) => { arg = e; }); return arg; };
  assert.equal(call({ date: '2026-01-01', limit: '5' }), undefined);
  assert.equal(call({})?.statusCode ?? undefined, undefined);
  assert.equal(call({ date: { gt: '0' } }).statusCode, 400);
  assert.equal(call({ id: ['a', 'b'] }).statusCode, 400);
});
