import test from 'node:test';
import assert from 'node:assert/strict';
import { habitStatus } from '../src/features/habits/habits.logic';

// 2027-01-04 is a Monday
test('a new three-times-a-week habit is due at once', () => {
  assert.deepEqual(habitStatus(3, [], '2027-01-04'), { week: Array(7).fill(false), count: 0, done: false, due: true });
});

test('it is spread out: not due the day after, due two days after', () => {
  assert.equal(habitStatus(3, ['2027-01-04'], '2027-01-05').due, false);
  assert.equal(habitStatus(3, ['2027-01-04'], '2027-01-06').due, true);
});

test('it is due when the days left are only just enough', () => {
  // Friday done once: two more needed, Saturday and Sunday left
  assert.equal(habitStatus(3, ['2027-01-08'], '2027-01-09').due, true);
});

test('done today, or enough times this week, is not due', () => {
  assert.equal(habitStatus(7, ['2027-01-04'], '2027-01-04').due, false);
  assert.equal(habitStatus(1, ['2027-01-04'], '2027-01-08').due, false);
});

test('the week starts on Monday, so last Sunday does not count', () => {
  const s = habitStatus(1, ['2027-01-03'], '2027-01-10');
  assert.equal(s.count, 0);
  assert.equal(s.due, true);
});
