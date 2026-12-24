import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNameMatcher, foodScope, exerciseScope, toFoodResult, toRoutineResult, SEARCH_GROUP_LIMIT } from '../src/features/search/search.query';
import { containsLiteral } from '../src/utils/likeMatch';
import { nameMatches } from '../src/utils/nameMatch';
import { loadClientModule } from './helpers/loadClientModule';
import { searchSchema } from '../src/features/search/search.schema';

test('buildNameMatcher trims and collapses spaces; matching is case-insensitive via containsLiteral', () => {
  const m = buildNameMatcher('  Chicken   BREAST ')!;
  assert.equal(m, 'Chicken BREAST');
  assert.deepEqual(containsLiteral(m), { contains: 'Chicken BREAST', mode: 'insensitive' });
});

test('buildNameMatcher rejects too short, too long and non-string input', () => {
  assert.equal(buildNameMatcher('a'), null);
  assert.equal(buildNameMatcher('  a '), null);
  assert.equal(buildNameMatcher('x'.repeat(101)), null);
  assert.ok(buildNameMatcher('x'.repeat(100)));
  assert.equal(buildNameMatcher(undefined), null);
  assert.equal(buildNameMatcher({ $ne: 'x' }), null);
  assert.equal(buildNameMatcher(['ab']), null);
});

test('metacharacters and operators are searched as plain text; LIKE wildcards are escaped', () => {
  for (const q of ['.*', '(a+)+$', '[a-z]+', '^abc']) assert.equal(containsLiteral(buildNameMatcher(q)!).contains, q);
  assert.equal(containsLiteral(buildNameMatcher('100%')!).contains, '100\\%');
  assert.equal(containsLiteral(buildNameMatcher('a_b')!).contains, 'a\\_b');
});

test('per-user scoping: custom rows only for the caller; recipes/routines are filtered by userId in the service', () => {
    assert.deepEqual(foodScope('u1'), { OR: [{ isCustom: false }, { userId: 'u1', isCustom: true }] });
  const ex = exerciseScope('u1') as any;
  assert.deepEqual(ex.OR[1], { userId: 'u1' });
  // a missing user must narrow to the global catalog, never drop the filter
  assert.deepEqual(foodScope(undefined), { isCustom: false });
  assert.ok(!JSON.stringify(foodScope('u1')).includes('u2'));
});

test('result mappers expose ids and display fields only', () => {
  const f = toFoodResult({ _id: 'abc', name: 'Oats', brand: 'B', servingSize: '40 g', calories: 150, userId: 'secret', isCustom: true });
  assert.deepEqual(f, { id: 'abc', name: 'Oats', brand: 'B', servingSize: '40 g', calories: 150, basis: undefined });
  assert.deepEqual(toRoutineResult({ _id: 'r', name: 'Push', exercises: [1, 2, 3], userId: 'x' }), { id: 'r', name: 'Push', exercisesCount: 3 });
  assert.equal(SEARCH_GROUP_LIMIT, 8);
});

test('searchSchema: q is a trimmed string of 2..100 characters', () => {
  const ok = (q: unknown) => searchSchema.safeParse({ query: { q } }).success;
  assert.equal(ok('ab'), true);
  assert.equal(ok('  ab  '), true);
  assert.equal(ok(' a '), false);
  assert.equal(ok(''), false);
  assert.equal(ok(undefined), false);
  assert.equal(ok('x'.repeat(101)), false);
  assert.equal(ok({ $ne: 'x' }), false);
  assert.equal(ok(['ab', 'cd']), false);
});

test('exercises are found however the name is spelled: "push up", "pushups", "push-up"', () => {
  const client = loadClientModule('client/src/utils/nameMatch.ts').nameMatches;
  const cases: Array<[string, string, boolean]> = [
    ...['push up', 'push ups', 'pushup', 'pushups', 'push-up', 'Push Up '].map((q): [string, string, boolean] => ['Push-Ups (Standard / Deficit)', q, true]),
    ['Pull-Ups / Chin-Ups', 'chin up', true], ['Dumbbell Floor Press (No Bench Required)', 'dumbbell press', true], ['Bodyweight Air Squat', 'squats', true],
    ['Bodyweight Air Squat', 'push up', false], ['Pull-Ups / Chin-Ups', 'push up', false], ['Plank', '%', false], ['50% Squat', '%', true],
  ];
  for (const [name, typed, expected] of cases) assert.deepEqual([nameMatches(name, typed), client(name, typed)], [expected, expected], `${typed} in ${name}`);
});
