import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTDEE } from '../src/features/profile/profile.service';
import { completeOnboardingSchema, tdeeSchema, updateProfileSchema } from '../src/features/profile/profile.schema';
import { ageOf, bodyNotice, findBodyProblem, isUnderweight, lowestHealthyWeightKg, minimumCalories, safeCalorieTarget } from '../src/features/health/bodyRules';

const yearsAgo = (n: number) => `${new Date().getUTCFullYear() - n}-01-01`;
const thin = { gender: 'male', dob: yearsAgo(22), heightCm: 172, currentWeightKg: 50, activityLevel: 'lightly_active' };
const average = { gender: 'female', dob: yearsAgo(30), heightCm: 165, currentWeightKg: 70, activityLevel: 'sedentary' };

test('an underweight person cannot choose weight loss, but can gain or keep their weight', () => {
  assert.equal(isUnderweight(thin), true);
  const problem = findBodyProblem({ ...thin, goal: 'lose_weight' }, { goal: 'lose_weight' });
  assert.equal(problem?.path, 'goal');
  assert.match(problem!.message, /underweight/);
  assert.match(problem!.message, /doctor/);
  for (const goal of ['gain_weight', 'maintain_weight']) assert.equal(findBodyProblem({ ...thin, goal }, { goal }), null);
  assert.equal(findBodyProblem({ ...average, goal: 'lose_weight' }, { goal: 'lose_weight' }), null);
});

test('eating less needs the details that tell whether it is safe; everything else works without them', () => {
  const lose = findBodyProblem({ goal: 'lose_weight' }, { goal: 'lose_weight' });
  assert.equal(lose?.path, 'goal');
  assert.match(lose!.message, /add your date of birth, gender, height and weight to your profile first/);
  assert.match(findBodyProblem({ ...average, dob: null, goal: 'lose_weight' }, { goal: 'lose_weight' })!.message, /add your date of birth to/);
  for (const gender of [undefined, 'female']) assert.equal(findBodyProblem({ gender, calorieDailyTarget: 1300 }, { calorieDailyTarget: 1300 })?.path, 'calorieDailyTarget');
  assert.equal(findBodyProblem({ calorieDailyTarget: 1500 }, { calorieDailyTarget: 1500 }), null);
  for (const goal of ['maintain_weight', 'gain_weight']) assert.equal(findBodyProblem({ goal }, { goal }), null);
  // stored earlier: other changes are still saved
  const before = { goal: 'lose_weight', calorieDailyTarget: 1300 };
  assert.equal(findBodyProblem({ ...before, targetWeightKg: 70 }, { ...before, targetWeightKg: 70 }, before), null);
});

test('sending a lower weight together with the weight-loss goal is refused; recording a true weight alone never is', () => {
  const before = { ...thin, currentWeightKg: 62, goal: 'lose_weight' };
  assert.equal(findBodyProblem({ ...before, currentWeightKg: 50 }, { currentWeightKg: 50, goal: 'lose_weight' }, before)?.path, 'goal');
  assert.equal(findBodyProblem({ ...before, currentWeightKg: 50 }, { currentWeightKg: 50 }, before), null);
});

test('a target weight in the underweight range is refused, a step up from a very low weight is not', () => {
  assert.equal(lowestHealthyWeightKg(172), 54.8);
  assert.equal(findBodyProblem({ ...average, targetWeightKg: 45 }, { targetWeightKg: 45 })?.path, 'targetWeightKg');
  assert.equal(findBodyProblem({ ...thin, targetWeightKg: 35 }, { targetWeightKg: 35 })?.path, 'targetWeightKg');
  assert.equal(findBodyProblem({ ...thin, targetWeightKg: 53 }, { targetWeightKg: 53 }), null);
  assert.equal(findBodyProblem({ ...average, targetWeightKg: 60 }, { targetWeightKg: 60 }), null);
});

test('under 18: no weight loss and no lower target; the adult BMI label is not used', () => {
  const teen = { ...average, dob: yearsAgo(15), heightCm: 160, currentWeightKg: 45 };
  assert.equal(isUnderweight(teen), false);
  assert.match(findBodyProblem({ ...teen, goal: 'lose_weight' }, { goal: 'lose_weight' })!.message, /under 18/);
  assert.equal(findBodyProblem({ ...teen, targetWeightKg: 40 }, { targetWeightKg: 40 })?.path, 'targetWeightKg');
  assert.equal(findBodyProblem({ ...teen, targetWeightKg: 50 }, { targetWeightKg: 50 }), null);
});

test('height and weight that cannot belong together are refused', () => {
  const p = { heightCm: 172, currentWeightKg: 500 };
  assert.match(findBodyProblem(p, p)!.message, /check both numbers/);
});

test('the suggested calories never go below what is safe', () => {
  const rec = computeTDEE({ ...thin, goal: 'lose_weight' }); // stored before the rule existed
  assert.equal(rec.recommendedCalories, rec.tdee);
  assert.match(rec.notice!, /underweight/);
  assert.ok(computeTDEE({ ...thin, goal: 'gain_weight' }).recommendedCalories > rec.tdee);
  const small = { gender: 'female', dob: yearsAgo(70), heightCm: 150, currentWeightKg: 50, activityLevel: 'sedentary', goal: 'lose_weight' };
  assert.equal(computeTDEE(small).recommendedCalories, 1200);
  assert.equal(computeTDEE({ ...small, gender: 'male', currentWeightKg: 45 }).recommendedCalories >= 1500, true);
  // ordinary weight loss is unchanged
  const usual = computeTDEE({ ...average, goal: 'lose_weight', activityLevel: 'very_active' });
  assert.equal(usual.recommendedCalories, usual.tdee - 500);
});

test('impossible bodies never give a number: the default is used instead', () => {
  for (const bad of [{ dob: '1900-01-01' }, { dob: '2090-01-01' }, { heightCm: 17 }, { currentWeightKg: 5000 }, { dob: 'nonsense' }]) {
    const r = computeTDEE({ ...average, ...bad });
    assert.deepEqual([r.tdee, r.recommendedCalories], [2000, 2000], JSON.stringify(bad));
  }
});

test('a calorie target below the minimum is refused, and an old stored one is not used', () => {
  assert.equal(findBodyProblem({ ...average, gender: 'male', calorieDailyTarget: 1300 }, { calorieDailyTarget: 1300 })?.path, 'calorieDailyTarget');
  assert.equal(findBodyProblem({ ...average, calorieDailyTarget: 1300 }, { calorieDailyTarget: 1300 }), null);
  assert.equal(findBodyProblem({ ...thin, calorieDailyTarget: 1600 }, { calorieDailyTarget: 1600 })?.path, 'calorieDailyTarget');
  assert.equal(safeCalorieTarget({ ...average, calorieDailyTarget: -400 }), 1200);
  assert.equal(safeCalorieTarget({ ...thin, calorieDailyTarget: 1270 }), minimumCalories(thin));
  assert.equal(safeCalorieTarget({ ...average, calorieDailyTarget: 1850 }), 1850);
  assert.equal(safeCalorieTarget({}), 2000);
});

test('profile and onboarding bodies: real dates of birth, plausible height, weight and targets', () => {
  const update = (body: unknown) => updateProfileSchema.safeParse({ body }).success;
  const ok = { dob: '1990-05-01', gender: 'male', heightCm: 180, currentWeightKg: 80, activityLevel: 'sedentary', goal: 'maintain_weight' };
  const onboarding = (body: unknown) => completeOnboardingSchema.safeParse({ body: { ...ok, ...(body as object) } }).success;
  assert.equal(onboarding({}), true);
  const bad = [{ heightCm: 17 }, { heightCm: 251 }, { currentWeightKg: 5 }, { currentWeightKg: 501 }, { dob: '2090-01-01' }, { dob: '1890-01-01' }, { dob: '2001-02-30' }, { dob: 'soon' },
    { calorieDailyTarget: 0.001 }, { calorieDailyTarget: -500 }, { calorieDailyTarget: 900 }, { calorieDailyTarget: 1e9 }, { proteinDailyTargetG: 0.1 }, { waterDailyTargetMl: 1e7 }, { targetWeightKg: 3 }];
  for (const b of bad) {
    assert.equal(update(b), false, JSON.stringify(b));
    assert.equal(onboarding(b), false, JSON.stringify(b));
  }
  assert.equal(update({ dob: '1990-05-01T00:00:00.000Z' }), true); // what the API returned
  assert.equal(tdeeSchema.safeParse({ body: {} }).success, true);
  assert.equal(tdeeSchema.safeParse({ body: { ...ok, currentWeightKg: 5000 } }).success, false);
});

test('age and notice helpers', () => {
  assert.equal(ageOf('2000-06-15', new Date('2026-06-14T12:00:00Z')), 25);
  assert.equal(ageOf('2000-06-15', new Date('2026-06-15T00:00:00Z')), 26);
  assert.equal(ageOf('x'), null);
  assert.equal(bodyNotice(average), null);
});

test('a stored weight-loss goal is judged again when height or date of birth changes', () => {
  const before = { ...average, goal: 'lose_weight' };
  const teen = findBodyProblem({ ...before, dob: yearsAgo(15) }, { dob: yearsAgo(15) }, before);
  assert.match(teen!.message, /under 18/);
  assert.match(findBodyProblem({ ...before, heightCm: 200 }, { heightCm: 200 }, before)!.message, /underweight/);
  assert.equal(findBodyProblem({ ...before, heightCm: 166 }, { heightCm: 166 }, before), null);
  const stored = { ...before, dob: new Date(yearsAgo(30)) };
  assert.equal(findBodyProblem({ ...stored, dob: yearsAgo(30) }, { dob: yearsAgo(30) }, stored), null); // the same day, sent back as text
  assert.equal(findBodyProblem({ ...before, goal: 'maintain_weight', dob: yearsAgo(15) }, { dob: yearsAgo(15), goal: 'maintain_weight' }, before), null);
});
