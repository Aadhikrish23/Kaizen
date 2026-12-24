import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClientModule } from './helpers/loadClientModule';
import { completeOnboardingSchema } from '../src/features/profile/profile.schema';
import { goalWarning } from '../src/features/goals/goals.logic';

const body = loadClientModule('client/src/utils/bodyChecks.ts');
const session = loadClientModule('client/src/features/workouts/session.ts');
const sections = loadClientModule('client/src/layouts/sections.ts');
const today = new Date(2026, 5, 15);

test('the ranges shown while typing are the ones the server accepts', () => {
  for (const [field, { min, max }] of Object.entries<{ min: number; max: number }>(body.BODY_RANGES)) {
    const shape = (completeOnboardingSchema.shape.body.shape as Record<string, { safeParse: (v: unknown) => { success: boolean } }>)[field];
    assert.ok(shape, field);
    assert.deepEqual([min - 1, min, max, max + 1].map((v) => shape.safeParse(v).success), [false, true, true, false], field);
    assert.equal(body.rangeProblem(field, String(min)), '');
    assert.notEqual(body.rangeProblem(field, String(max + 1)), '');
  }
});

test('weight loss is not offered to underweight people or minors', () => {
  assert.match(body.weightLossProblem(47, 172, '2000-01-01', today), /underweight/);
  assert.equal(body.weightLossProblem(80, 172, '2000-01-01', today), '');
  assert.match(body.weightLossProblem(80, 172, '2010-01-01', today), /under 18/);
  const lowest = body.lowestHealthyWeightKg(172);
  assert.equal(body.weightLossProblem(lowest, 172, '2000-01-01', today), '');
});

test('age counts whole years, and impossible birth dates are explained', () => {
  assert.equal(body.ageOn('2000-06-15', today), 26);
  assert.equal(body.ageOn('2000-06-16', today), 25);
  assert.match(body.dobProblem('2027-01-01', today), /future/);
  assert.match(body.dobProblem('2020-01-01', today), /13/);
  assert.equal(body.dobProblem('2000-01-01', today), '');
});

const set = (reps: number, completed: boolean, weightKg = 0) => ({ setNumber: 1, reps, weightKg, completed });

test('session totals count ticked sets only and keep seconds apart from repetitions', () => {
  const totals = session.sessionTotals([
    { exerciseName: 'Wall Push-Ups', sets: [set(8, true), set(8, false)] },
    { exerciseName: 'Standard Forearm Plank', repUnit: 'seconds', sets: [set(20, true)] },
    { exerciseName: 'Bodyweight Air Squat', sets: [set(10, false)] },
  ]);
  assert.deepEqual(totals, { exercises: 2, sets: 2, reps: 8, seconds: 20, volumeKg: 0 });
  assert.equal(session.describeTotals(totals), '2 sets, 8 reps, 20 s held');
});

test('unsaved work is kept per person and day, and a broken entry is ignored', () => {
  const map = new Map<string, string>();
  const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  const draft = { splitName: 'A', exercises: [{ exerciseName: 'X', sets: [set(5, true)] }], duration: '30', notes: '', baseUpdatedAt: null };
  assert.equal(session.writeDraft(store, 'u1', '2026-06-15', draft), true);
  assert.deepEqual(session.readDraft(store, 'u1', '2026-06-15'), draft);
  assert.equal(session.hasCompletedSets(session.readDraft(store, 'u1', '2026-06-15')), true);
  assert.equal(session.readDraft(store, 'u2', '2026-06-15'), null);
  assert.equal(session.readDraft(store, 'u1', '2026-06-16'), null);
  session.removeDraft(store, 'u1', '2026-06-15');
  assert.equal(session.readDraft(store, 'u1', '2026-06-15'), null);
  for (const key of [...map.keys(), 'kaizen_workout_draft:u1:2026-06-15']) map.set(key, '{broken');
  assert.equal(session.readDraft(store, 'u1', '2026-06-15'), null);
});

test('every section has an address that leads back to it', () => {
  for (const tab of sections.TABS) assert.equal(sections.sectionOf(sections.pathFor(tab)).tab, tab);
  assert.deepEqual(sections.sectionOf(sections.pathFor('workouts', 'planner')), { tab: 'workouts', sub: 'planner' });
  assert.equal(sections.sectionOf('/dashboard/nonsense').tab, 'dashboard');
  assert.equal(sections.dateFromSearch('?date=2026-02-28'), '2026-02-28');
  assert.equal(sections.dateFromSearch('?date=2026-02-31'), null);
});

test('a set that cannot be saved is named, and a ticked set without a number does not count', () => {
  const bad = (patch: object) => session.setProblem([{ exerciseName: 'Bodyweight Air Squat', sets: [set(5, true), { ...set(5, true), setNumber: 2, ...patch }] }]);
  assert.equal(bad({}), '');
  assert.equal(bad({ rpe: 11 }), 'Set 2 of Bodyweight Air Squat: the effort must be from 1 to 10.');
  assert.match(bad({ reps: -1 }), /Set 2 .*repetitions/);
  assert.match(bad({ weightKg: 1001 }), /Set 2 .*weight/);
  assert.equal(session.sessionTotals([{ exerciseName: 'X', sets: [set(0, true), set(6, true)] }]).sets, 1);
  assert.equal(session.sessionTotals([{ exerciseName: 'X', sets: [set(0, true)] }]).exercises, 0);
});

test('a goal that is too fast or too heavy gets the same warning on the settings page and in the goal progress', () => {
  const start = '2026-12-24';
  const cases: Array<[number, number, string, RegExp | null]> = [
    [62.85, 58, '2026-12-31', /lose 4\.9 kg a week.*2027-01-27/],
    [50, 58, '2026-12-26', /gain 28 kg a week.*2027-04-15/],
    [50, 150, '2030-01-01', /very high weight/],
    [80, 76, '2027-01-21', null], // 1 kg a week
    [50, 55, '2027-03-04', null], // 0.5 kg a week
    [80, 70, '', null],
    [80, 70, '2026-12-01', null],
  ];
  for (const [current, target, date, expected] of cases) {
    const shown = body.goalWarning(current, target, date, start, 172);
    assert.equal(shown, goalWarning({ currentWeightKg: current, targetWeightKg: target, targetDate: date, today: start, heightCm: 172 }) ?? '', `${current} to ${target}`);
    if (expected) assert.match(shown, expected);
    else assert.equal(shown, '');
  }
});

test('meals added offline count in the day at once, only for their owner, kind and day, and never twice', () => {
  const pending = loadClientModule('client/src/offline/pending.ts');
  const item = (id: string, over: object = {}, extra: object = {}) => ({ clientRequestId: id, userId: 'u1', kind: 'meal', status: 'pending', body: { name: 'Dal', calories: 500, protein: 10.1, date: '2026-12-24', ...extra }, ...over });
  const items = [item('a'), item('b', { userId: 'u2' }), item('c', { kind: 'water' }), item('d', { status: 'failed' }), item('e', {}, { date: '2026-12-25' })];
  const waiting = pending.waitingFor(items, 'u1', 'meal', '2026-12-24');
  assert.deepEqual(waiting.map((i: any) => i.clientRequestId), ['a']);
  const day = { totalCalories: 1272, totalProtein: 13.1, totalCarbs: 0, totalFat: 0, meals: [{ _id: 'm', name: 'Rice', calories: 1272 }] };
  const shown = pending.withWaitingMeals(day, waiting);
  assert.deepEqual([shown.totalCalories, shown.totalProtein, shown.meals.length, shown.meals[1].waiting], [1772, 23.2, 2, true]);
  assert.equal(day.meals.length, 1);
  assert.equal(pending.withWaitingMeals({ ...day, meals: [{ ...day.meals[0], clientRequestId: 'a' }] }, waiting).totalCalories, 1272);
});

test('the meal type follows the time of day', () => {
  const { mealTypeAt } = loadClientModule('client/src/utils/clockTime.ts');
  assert.deepEqual([8, 13, 17, 21, 0].map((h) => mealTypeAt(new Date(2026, 5, 15, h))), ['breakfast', 'lunch', 'snack', 'dinner', 'snack']);
});
