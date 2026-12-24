import { addExerciseToDaySchema, saveCustomPlanSchema } from '../src/features/planner/planner.schema';
import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createMealLogSchema } from '../src/features/meals/meal.schema';
import { createWaterLogSchema } from '../src/features/water/water.schema';
import { upsertWeightSchema } from '../src/features/weight/weight.schema';
import { upsertSleepSchema } from '../src/features/sleep/sleep.schema';
import { measurementLogSchema } from '../src/features/measurements/measurement.schema';
import { createWorkoutSchema } from '../src/features/workouts/workout.schema';
import { createFoodSchema } from '../src/features/foods/food.schema';
import { isPlausibleMealTime } from '../src/utils/limits';
import { describeIssue, findNullCharacter, validateRequest } from '../src/middleware/validate';

const D = '2026-03-02';
const check = (schema: any, base: object) => (over: object) => schema.safeParse({ body: { ...base, ...over } }).success;
const each = (accepts: (o: object) => boolean, good: object[], bad: object[]) => {
  for (const g of good) assert.equal(accepts(g), true, JSON.stringify(g));
  for (const b of bad) assert.equal(accepts(b), false, JSON.stringify(b));
};

test('meals', () => {
  each(check(createMealLogSchema, { name: 'Rice', calories: 300, mealType: 'lunch', time: '01:05 PM', date: D }),
    [{}, { calories: 0 }, { time: '08:30' }, { protein: 12.5 }],
    [{ calories: 99999 }, { calories: -500 }, { protein: 5000 }, { name: 'x'.repeat(201) }, { date: '2026-02-30' }, { time: '27:99' }, { time: '99' }]);
});

test('water, weigh-ins and sleep', () => {
  each(check(createWaterLogSchema, { amount: 250, time: '09:00', date: D }), [{}], [{ amount: 0 }, { amount: 99999 }, { time: '25:00' }, { date: '2026-13-01' }]);
  each(check(upsertWeightSchema, { weight: 62.85, date: D }), [{}], [{ weight: 3 }, { weight: 5000 }]);
  each(check(upsertSleepSchema, { date: D, bedtime: '23:00', wakeTime: '07:00' }),
    [{}, { bedtime: '07:00', durationMinutes: 480 }],
    [{ bedtime: '07:00' }, { bedtime: '99:00' }, { durationMinutes: 5000 }]);
});

test('measurements', () => {
  each(check(measurementLogSchema, { date: D }), [{ waistCm: 80 }, { bodyFatPercentage: 15 }], [{ waistCm: 5000 }, { bodyFatPercentage: 100 }, { armsCm: 1 }]);
});

test('workouts', () => {
  const set = { setNumber: 1, weightKg: 60, reps: 8, completed: true };
  const workout = (sets: unknown[]) => ({ exercises: [{ exerciseName: 'Bench', targetMuscle: 'chest', sets }] });
  each(check(createWorkoutSchema, { date: D, splitName: 'Push', ...workout([set]) }),
    [{}, workout([{ ...set, reps: 45 }])],
    [workout([{ ...set, weightKg: 100000 }]), workout([{ ...set, reps: 100000 }]), workout(Array(51).fill(set)), { durationMinutes: 99999 }]);
});

test('custom plans', () => {
  const day = (targetSets: number, n = 1) => ({ schedule: [{ dayNumber: 1, dayName: 'Monday', title: 'A', exercises: Array(n).fill({ exerciseName: 'Squat', targetSets }) }] });
  each(check(saveCustomPlanSchema, {}), [day(5)], [day(20000), day(3, 31)]);
});

test('custom foods', () => {
  each(check(createFoodSchema, { name: 'Dosa', servingSize: '1', calories: 130 }), [{}, { protein: 3 }], [{ calories: 1e8 }, { fat: -1 }]);
});

test('meal times written by a browser in another language are accepted', () => {
  assert.equal(isPlausibleMealTime('午前8:30'), true);
  assert.equal(isPlausibleMealTime('8:30 a.m.'), true);
  assert.equal(isPlausibleMealTime('13:30 PM'), false);
});

test('the error message says what is wrong instead of "validation failed"', async () => {
  assert.equal(describeIssue({ path: ['body', 'goal'], message: 'Invalid option' }), 'goal: Invalid option');
  let sent: any;
  const res: any = { status: (s: number) => ({ json: (b: any) => { sent = { s, b }; } }) };
  await validateRequest(createWaterLogSchema)({ body: { amount: 99999, time: '09:00', date: D }, query: {}, params: {} } as any, res, () => assert.fail('should not pass'));
  assert.equal(sent.s, 400);
  assert.match(sent.b.error.message, /Amount must be between 1 and 5000 ml/);
});

test('text with a null character is refused before it reaches the database', () => {
  assert.equal(findNullCharacter({ body: { name: 'ok', list: [{ a: 'x\u0000' }] } }), 'body.list.0.a');
  assert.equal(findNullCharacter({ body: { name: 'ok' } }), null);
});

test('text that cannot be stored and requests nested too deeply are the sender\'s mistake', async () => {
  const run = (body: unknown) => {
    const out: any = { next: false };
    const res: any = { status: (s: number) => ({ json: (b: any) => { out.status = s; out.body = b; } }) };
    return validateRequest(z.object({ body: z.any() }))({ body, query: {}, params: {} } as any, res, (e?: any) => { out.next = true; out.error = e; }).then(() => out);
  };
  assert.equal(findNullCharacter({ body: { name: 'half \ud83d' } }), 'body.name');
  assert.equal(findNullCharacter({ body: { name: 'whole \u{1f600}' } }), null);
  assert.equal((await run({ name: '\udc00' })).status, 400);
  assert.equal((await run(JSON.parse('['.repeat(40000) + ']'.repeat(40000)))).status, 400);
  assert.equal((await run({ a: [{ b: [{ c: { d: 1 } }] }] })).next, true);
});

test('a plan has limits, and fields it does not know are dropped, not stored', async () => {
  const exercise = { exerciseName: 'Air Squat', needsCalibration: true, minReps: 8 };
  const day = (over: object = {}) => ({ dayNumber: 1, dayName: 'Monday', title: 'Legs', exercises: [exercise], unresolvedSlots: ['x'], ...over });
  const plan = (schedule: unknown) => saveCustomPlanSchema.safeParse({ body: { schedule } }).success;
  assert.equal(plan([day()]), true);
  assert.equal(plan([day(), day()]), false); // Monday twice
  assert.equal(plan([day({ exercises: Array(31).fill(exercise) })]), false);
  const add = (over: object) => addExerciseToDaySchema.safeParse({ body: { dayNumber: 1, exercise: { ...exercise, ...over } } }).success;
  assert.equal(add({ videoUrl: 'https://www.youtube.com/embed/IODxDxX7oi4' }), true);
  for (const over of [{ videoUrl: 'https://example.com/x' }, { videoUrl: 'javascript:void(0)' }, { exerciseId: 'x'.repeat(65) }, { targetSets: 21 }]) assert.equal(add(over), false, JSON.stringify(over));

  const req: any = { body: { schedule: [{ ...day(), extra: 'x', exercises: [{ ...exercise, extra: 'x' }] }], extra: 'x' }, query: {}, params: {} };
  await new Promise<void>((resolve) => void validateRequest(saveCustomPlanSchema, { keepOnlyKnown: true })(req, {} as any, () => resolve()));
  assert.ok(!JSON.stringify(req.body).includes('extra'));
  assert.deepEqual([req.body.schedule[0].unresolvedSlots, req.body.schedule[0].exercises[0].needsCalibration, req.body.schedule[0].exercises[0].minReps], [['x'], true, 8]);
});
