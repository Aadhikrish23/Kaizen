import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadClientModule } from './helpers/loadClientModule';
import { completeOnboardingSchema } from '../src/features/profile/profile.schema';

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
