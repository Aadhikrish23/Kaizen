import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBalancedWeeklyPlan, chooseWorkoutDays } from '../src/features/planner/engine/weeklyBalanceEngine';
import { nextBodyweightTarget, progressFromSession } from '../src/features/planner/engine/bodyweightAdaptation';
import { calibratePushupPrescription } from '../src/features/planner/engine/bodyweightProgressionEngine';
import { COMPREHENSIVE_EXERCISE_CATALOG } from '../src/features/planner/engine/exerciseCatalog';
import { repairDayNames } from '../src/features/workouts/plan.store';
import { summarizePerformed } from '../src/features/workouts/workout.volume';
import { ruleFromNotes } from '../src/features/planner/engine/painRules';
import { easedLoad, openConcern } from '../src/features/planner/engine/easedSession';
import { buildExerciseProgress } from '../src/features/analytics/exerciseProgress';

const prefs: any = { daysPerWeek: 3, sessionDurationMinutes: 45, splitStyle: 'full_body', experienceLevel: 'beginner', targetFocus: 'general_fitness' };
const PUSH = 'Push-Ups (Standard / Deficit)';
const ex = (over: object = {}): any => ({ exerciseName: PUSH, targetMuscle: 'chest', equipment: 'bodyweight', targetSets: 3, targetReps: 6, repUnit: 'reps', restSeconds: 60, ...over });
const sets = (reps: number[], over: object = {}) => reps.map((r) => ({ reps: r, completed: true, ...over }));

test('training days carry their real weekday, with and without preferred days', () => {
  const names = (p: object) => generateBalancedWeeklyPlan({ ...prefs, ...p }, [], 60, []).schedule;
  for (const p of [{}, { preferredDays: ['Monday', 'Wednesday', 'Friday'] }, { daysPerWeek: 4, preferredDays: ['Monday', 'Wednesday', 'Friday'] }]) {
    assert.deepEqual(names(p).map((d) => d.dayName), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  }
  assert.deepEqual(names({}).filter((d) => !d.isRestDay).map((d) => d.dayName), ['Monday', 'Wednesday', 'Friday']);
  assert.deepEqual(chooseWorkoutDays(2, ['Saturday', 'Tuesday']), [1, 5]);
  assert.deepEqual(chooseWorkoutDays(4, ['Monday']), [0, 1, 3, 4]);
});

test('weekday names stored wrongly by an earlier version are corrected; own names are kept', () => {
  const day = (dayNumber: number, dayName: string): any => ({ dayNumber, dayName, exercises: [] });
  assert.deepEqual(repairDayNames([day(1, 'Monday'), day(2, 'Wednesday'), day(3, 'Leg day')]).map((d) => d.dayName), ['Monday', 'Tuesday', 'Leg day']);
});

test('the plan uses the push-ups someone can do, and never asks for more than that in one set', () => {
  const pushFor = (max: number) => generateBalancedWeeklyPlan(prefs, [], 50, [], 0, max).schedule.flatMap((d) => d.exercises).filter((e) => /push-up/i.test(e.exerciseName));
  assert.ok(pushFor(0).every((e) => e.exerciseName === 'Wall Push-Ups'));
  assert.ok(pushFor(3).every((e) => e.exerciseName === 'Incline Push-Ups (Hands Elevated)'));
  for (const max of [4, 5, 6, 8, 9, 12, 15]) {
    const p = calibratePushupPrescription(max);
    assert.equal(p.exerciseName, PUSH);
    assert.ok(p.targetReps < max, `${max} -> ${p.targetReps}`);
  }
});

test('without any equipment nothing in the plan needs a bar, and no session repeats a movement', () => {
  for (const splitStyle of ['full_body', 'upper_lower', 'ppl', 'home_dumbbell']) {
    for (const day of generateBalancedWeeklyPlan({ ...prefs, splitStyle }, [], 50, [], 0, 3).schedule) {
      const names = day.exercises.map((e) => e.exerciseName);
      assert.equal(new Set(names).size, names.length, `${splitStyle}: ${names.join(', ')}`);
      assert.ok(!names.includes('Inverted Bodyweight Row'));
      for (const n of names) assert.equal(COMPREHENSIVE_EXERCISE_CATALOG.find((c) => c.name === n)?.pullupBarRequired, false, n);
    }
  }
});

test('targets go up a little when every set was done', () => {
  assert.deepEqual([nextBodyweightTarget(ex(), sets([6, 6, 7]))!.direction, nextBodyweightTarget(ex(), sets([6, 6, 7]))!.targetReps], ['up', 7]);
  assert.equal(nextBodyweightTarget(ex({ targetReps: 10 }), sets([10, 10, 10]))!.targetReps, 12);
  const plank = nextBodyweightTarget(ex({ exerciseName: 'Standard Forearm Plank', repUnit: 'seconds', targetReps: 20 }), sets([20, 25, 20]))!;
  assert.equal(plank.targetReps, 25);
  assert.match(plank.reason, /25 s/);
});

test('at the top of the range the harder version comes next, or one more set when there is none', () => {
  const next = nextBodyweightTarget(ex({ targetReps: 15 }), sets([15, 15, 15]))!;
  assert.equal(next.exerciseName, 'Diamond Push-Ups');
  assert.equal(next.targetReps, 5);
  assert.equal(nextBodyweightTarget(ex({ exerciseName: 'Bodyweight Air Squat', targetReps: 20 }), sets([20, 20, 20]))!.targetSets, 4);
});

test('targets go down when it was too much, and stay when it was close or everything was needed', () => {
  assert.equal(nextBodyweightTarget(ex(), sets([3, 2, 1]))!.exerciseName, 'Incline Push-Ups (Hands Elevated)');
  const lower = nextBodyweightTarget(ex({ targetReps: 12 }), sets([8, 7, 6]))!;
  assert.deepEqual([lower.direction, lower.exerciseName, lower.targetReps], ['down', PUSH, 7]);
  assert.equal(nextBodyweightTarget(ex(), sets([6, 6, 5]))!.direction, 'hold');
  assert.equal(nextBodyweightTarget(ex(), sets([6, 6, 6], { rpe: 10 }))!.direction, 'hold');
  assert.equal(nextBodyweightTarget(ex(), sets([6, 6])), null); // not finished: no judgement
});

const plan = (): any => ({ dailyAdaptations: [], schedule: [{ dayNumber: 1, exercises: [ex()] }, { dayNumber: 3, exercises: [ex(), ex({ exerciseName: 'Bodyweight Air Squat', targetReps: 12 })] }] });
const log = (date: string, reps: number[]) => ({ date, exercises: [{ exerciseName: PUSH, sets: sets(reps) }] });
const reps = (r: any) => r.schedule.map((d: any) => d.exercises[0].targetReps);

test('a session moves the target on every day; saving it again does not count twice, and a correction replaces it', () => {
  const p = plan();
  const first = progressFromSession(p, log('2026-03-02', [6, 6, 6]), { apply: true });
  assert.deepEqual(reps(first), [7, 7]);
  assert.deepEqual(reps(p), [6, 6]); // the input is not changed
  const again = progressFromSession({ schedule: first.schedule, dailyAdaptations: first.adaptations }, log('2026-03-02', [6, 6, 6]), { apply: true });
  assert.deepEqual(reps(again), [7, 7]);
  assert.equal(again.adaptations.length, 1);
  const corrected = progressFromSession({ schedule: again.schedule, dailyAdaptations: again.adaptations }, log('2026-03-02', [6, 5, 5]), { apply: true });
  assert.deepEqual(reps(corrected), [6, 6]);
  const removed = progressFromSession({ schedule: again.schedule, dailyAdaptations: again.adaptations }, { date: '2026-03-02', exercises: [] }, { apply: true });
  assert.deepEqual([reps(removed), removed.adaptations.length], [[6, 6], 0]);
});

test('moving to an easier version can be taken back as well', () => {
  const down = progressFromSession(plan(), log('2026-03-02', [2, 1, 1]), { apply: true });
  assert.equal(down.schedule[0].exercises[0].exerciseName, 'Incline Push-Ups (Hands Elevated)');
  const back = progressFromSession({ schedule: down.schedule, dailyAdaptations: down.adaptations }, log('2026-03-02', [6, 6, 6]), { apply: true });
  assert.deepEqual([back.schedule[0].exercises[0].exerciseName, back.schedule[0].exercises[0].targetReps], [PUSH, 7]);
});

test('an older session does not undo what a newer one decided; an own plan gets advice only', () => {
  const newer = progressFromSession(plan(), log('2026-03-04', [6, 6, 6]), { apply: true });
  const older = progressFromSession({ schedule: newer.schedule, dailyAdaptations: newer.adaptations }, log('2026-03-02', [1, 1, 1]), { apply: true });
  assert.deepEqual(reps(older), [7, 7]);
  const own = progressFromSession(plan(), log('2026-03-02', [6, 6, 6]), { apply: false });
  assert.deepEqual(reps(own), [6, 6]);
  assert.match(own.adaptations[0].reason, /Next time: 3 x 7/);
});

test('only ticked sets count as done, and seconds are kept apart from repetitions', () => {
  const exercises = [
    { exerciseName: PUSH, sets: [{ reps: 6, completed: true }, { reps: 5, completed: true }, { reps: 6, completed: false }] },
    { exerciseName: 'Standard Forearm Plank', sets: [{ reps: 30, completed: true }] }, // saved before the unit was stored
    { exerciseName: 'Bodyweight Air Squat', sets: [{ reps: 12, completed: false }] },
  ];
  assert.deepEqual(summarizePerformed(exercises), { exercises: 2, sets: 3, reps: 11, seconds: 30 });
  assert.deepEqual(summarizePerformed(null), { exercises: 0, sets: 0, reps: 0, seconds: 0 });
});

test('progress per exercise: sessions in order, best set and its date', () => {
  const progress = buildExerciseProgress([
    { date: '2026-03-04', exercises: [{ exerciseName: PUSH, sets: sets([5, 6]) }] },
    { date: '2026-03-02', exercises: [{ exerciseName: PUSH, sets: sets([3, 4]) }, { exerciseName: 'Standard Forearm Plank', repUnit: 'seconds', sets: sets([20]) }] },
  ]);
  const push = progress.find((p) => p.exerciseName === PUSH)!;
  assert.deepEqual(push.sessions.map((s) => [s.date, s.total, s.best]), [['2026-03-02', 7, 4], ['2026-03-04', 11, 6]]);
  assert.deepEqual([push.best, push.bestDate, push.unit], [6, '2026-03-04', 'reps']);
  assert.equal(progress.find((p) => p.exerciseName === 'Standard Forearm Plank')!.unit, 'seconds');
});

test('a ticked set left blank is not judged: the target neither falls nor rises because of it', () => {
  assert.equal(nextBodyweightTarget(ex(), sets([6, 6, 0])), null);
  assert.equal(nextBodyweightTarget(ex(), sets([0, 0, 0])), null);
  assert.equal(nextBodyweightTarget(ex(), sets([6, 6, 6, 0]))!.direction, 'up');
});

test('after a note about pain nothing that loads that part gets harder; the rest goes on', () => {
  const SQUAT = 'Bodyweight Air Squat';
  const row = ex({ exerciseName: 'Dumbbell Goblet Squat', targetMuscle: 'legs', equipment: 'dumbbell', suggestedWeightKg: 10, targetReps: 10 });
  const p = () => ({ dailyAdaptations: [], schedule: [{ dayNumber: 1, exercises: [ex(), ex({ exerciseName: SQUAT, targetReps: 12 }), row] }] }) as any;
  const done = { date: '2026-03-02', exercises: [
    { exerciseName: PUSH, sets: sets([6, 6, 6]) }, { exerciseName: SQUAT, sets: sets([12, 12, 12]) }, { exerciseName: 'Dumbbell Goblet Squat', sets: sets([12, 12, 12], { weightKg: 10 }) },
  ] };
  const run = (note: string | null) => {
    const r = progressFromSession(p(), done, { apply: true, rule: ruleFromNotes(note) });
    return { targets: r.schedule[0].exercises.map((e) => e.targetReps), entries: r.adaptations };
  };
  assert.deepEqual(run(null).targets, [7, 14, 10]);
  const knee = run('knee pain during squats');
  assert.deepEqual(knee.targets, [7, 12, 10]);
  assert.deepEqual(knee.entries.map((e) => [e.exerciseName, e.auto!.direction, e.auto!.careful]), [[PUSH, 'up', undefined], [SQUAT, 'hold', 'pain'], ['Dumbbell Goblet Squat', 'hold', 'pain']]);
  for (const e of knee.entries.slice(1)) assert.match(e.reason, /noted pain.*until the pain is gone/);
  assert.deepEqual(run('sharp pain in my shoulder').targets, [6, 14, 10]);
  assert.match(run('my wrist hurts').entries[0].reason, /easier version \(Incline/);
  for (const note of ['pain on the last set', 'headache all day', 'felt dizzy', 'trained with a fever', 'chest pain']) assert.deepEqual(run(note).targets, [6, 12, 10], note);
  for (const note of ['no knee pain today', 'legs are sore, good session', '']) assert.deepEqual(run(note).targets, [7, 14, 10], note);
});

test('pain does not stop a target from getting easier', () => {
  const r = progressFromSession(plan(), log('2026-03-02', [2, 1, 1]), { apply: true, rule: ruleFromNotes('shoulder hurts') });
  assert.equal(r.schedule[0].exercises[0].exerciseName, 'Incline Push-Ups (Hands Elevated)');
  assert.match(r.adaptations[0].reason, /noted pain/);
});

test('which exercises a note is about', () => {
  const affects = (note: string, exerciseName: string) => ruleFromNotes(note)!.affects({ exerciseName });
  assert.equal(affects('my back hurts', 'Dumbbell Romanian Deadlift (RDL)'), true);
  assert.equal(affects('my back hurts', 'Bodyweight Air Squat'), true);
  assert.equal(affects('I came back after a break and my knee hurts', PUSH), false);
  assert.equal(affects('ankle is swollen', 'Dumbbell Goblet Squat'), true);
  assert.equal(affects('elbow is paining', 'Pull-Ups / Chin-Ups'), true);
  assert.equal(affects('elbow is paining', 'My own exercise'), true);
  assert.equal(ruleFromNotes(undefined), null);
});

test('someone new to training starts gently with the legs too, not only with push-ups', () => {
  const legs = (level: string, max: number) => generateBalancedWeeklyPlan({ ...prefs, experienceLevel: level }, [], 50, [], 0, max).schedule.flatMap((d) => d.exercises);
  const weak = legs('beginner', 3);
  const squat = weak.find((e) => e.exerciseName === 'Bodyweight Air Squat')!;
  assert.deepEqual([squat.targetSets, squat.targetReps], [3, 8]);
  for (const e of weak.filter((x) => /lunge/i.test(x.exerciseName))) assert.ok(e.targetSets <= 2 && e.targetReps <= 8, `${e.exerciseName} ${e.targetSets} x ${e.targetReps}`);
  assert.ok(weak.every((e) => e.targetSets <= 3));
  assert.equal(legs('beginner', 12).find((e) => e.exerciseName === 'Bodyweight Air Squat')!.targetReps, 12);
});

test('what an earlier note leaves open for the next session', () => {
  const SQUAT = 'Bodyweight Air Squat';
  const squat = ex({ exerciseName: SQUAT, targetMuscle: 'legs' });
  const log = (notes: string, name = SQUAT, over: object = {}) => ({ notes, exercises: [{ exerciseName: name, sets: sets([6, 6]), ...over }] });
  const eased = { from: SQUAT, sets: 2, reps: 3, note: '' };
  assert.equal(openConcern(squat, [log('all good')]), null);
  assert.equal(openConcern(squat, [log('twisted my ankle on the stairs')]), 'pain');
  assert.equal(openConcern(ex(), [log('twisted my ankle on the stairs')]), null); // push-ups are not affected
  assert.equal(openConcern(squat, [log('knee pain'), log('', PUSH)]), 'pain'); // another exercise says nothing about it
  assert.equal(openConcern(squat, [log('knee pain'), log('', SQUAT, { eased, sets: sets([3]) })]), 'pain'); // not all done
  assert.equal(openConcern(squat, [log('knee pain'), log('', SQUAT, { eased, sets: sets([3, 3]) })]), null);
  assert.equal(openConcern(squat, [log('knee pain'), log('knee pain is gone')]), null);
  assert.equal(openConcern(ex(), [log('cold and cough')]), 'unwell');
  assert.equal(openConcern(ex(), [log('cold and cough'), log('felt fine')]), null);
});

test('the next session is easier in the way that was announced, and says why', () => {
  const push = easedLoad(ex({ targetSets: 3, targetReps: 10 }), 'pain', [ex()]);
  assert.deepEqual([push.exercise.exerciseName, push.exercise.targetSets, push.exercise.targetReps, push.eased.from], ['Incline Push-Ups (Hands Elevated)', 2, 8, PUSH]);
  assert.match(push.eased.note, /pain or an injury.*comes back/);
  const ill = easedLoad(ex({ targetSets: 3, targetReps: 10 }), 'unwell', [ex()]);
  assert.deepEqual([ill.exercise.exerciseName, ill.exercise.targetSets, ill.exercise.targetReps], [PUSH, 2, 5]);
  const press = ex({ exerciseName: 'Dumbbell Floor Press', equipment: 'dumbbell', targetReps: 10, suggestedWeightKg: 14 });
  assert.equal(easedLoad(press, 'pain', [press], [8, 10, 14]).exercise.suggestedWeightKg, 8);
  assert.equal(easedLoad(press, 'pain', [press]).exercise.suggestedWeightKg, 9.5);
});

test('an eased session never changes the normal target; it comes back when all of it was done', () => {
  const plan: any = { schedule: [{ dayNumber: 1, dayName: 'Monday', isRestDay: false, exercises: [ex({ targetSets: 3, targetReps: 10 })] }], dailyAdaptations: [] };
  const run = (reps: number[]) => progressFromSession(plan, { date: '2026-03-04', exercises: [{ exerciseName: 'Incline Push-Ups (Hands Elevated)', eased: { from: PUSH, sets: 2, reps: 8, note: '' }, sets: sets(reps) }] }, { apply: true });
  for (const [reps, text] of [[[8, 8], /normal one is back: 3 x 10/], [[8], /stays easy too/]] as Array<[number[], RegExp]>) {
    const { schedule, adaptations } = run(reps);
    assert.deepEqual([schedule[0].exercises[0].exerciseName, schedule[0].exercises[0].targetSets, schedule[0].exercises[0].targetReps], [PUSH, 3, 10]);
    assert.match(adaptations[0].reason, text);
  }
});
