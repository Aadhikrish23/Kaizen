// Service-level checks on a REAL PostgreSQL for the paths the smoke script does not reach with real data (admin success paths,
// routines, exercises, foods, meals, sleep, measurements, workouts, summary, goals, recipes). Run with `npm run test:integration`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma, disconnectDb } from '../../src/config/prisma';
import * as authService from '../../src/features/auth/auth.service';
import * as admin from '../../src/features/admin/admin.service';
import * as routines from '../../src/features/routines/routine.service';
import * as exercises from '../../src/features/exercises/exercise.service';
import * as foods from '../../src/features/foods/food.service';
import * as meals from '../../src/features/meals/meal.service';
import * as sleep from '../../src/features/sleep/sleep.service';
import * as measurements from '../../src/features/measurements/measurement.service';
import * as workouts from '../../src/features/workouts/workout.service';
import * as summary from '../../src/features/summary/summary.service';
import * as profile from '../../src/features/profile/profile.service';
import * as goals from '../../src/features/goals/goals.service';
import * as recipes from '../../src/features/recipes/recipe.service';
import * as analytics from '../../src/features/analytics/analytics.service';
import * as weight from '../../src/features/weight/weight.service';
import * as planner from '../../src/features/planner/planner.service';
import * as reminders from '../../src/features/reminders/reminders.service';
import { loadPlan, newPlan, savePlan } from '../../src/features/workouts/plan.store';
import { globalSearch } from '../../src/features/search/search.service';
import { loadAggregate } from '../../src/features/reports/aggregate.service';

const skip = !process.env.DATABASE_URL && 'DATABASE_URL not set (run npm run test:integration)';
const RUN = Date.now().toString(36);
const created: string[] = [];
const register = async (label: string) => {
  const res: any = await authService.register({ name: `Svc ${label}`, email: `svc_${RUN}_${label}@example.com`, password: 'integration-pass-1' });
  created.push(res.user.id);
  return res.user.id as string;
};
const TODAY = new Date().toISOString().slice(0, 10);

test.after(async () => {
  if (skip) return;
  await prisma.adminAuditLog.deleteMany({ where: { adminId: { in: created } } });
  await prisma.foodItem.deleteMany({ where: { name: { startsWith: `svc_${RUN}` } } });
  await prisma.user.deleteMany({ where: { id: { in: created } } });
  await prisma.workspace.deleteMany({ where: { id: { in: created } } });
  await disconnectDb();
});

test('admin: stats, user list and search, role change with audit, last-admin guard, deactivation revokes tokens', { skip }, async () => {
  const a = await register('adminA');
  const b = await register('adminB');
  const c: any = await authService.register({ name: 'Svc C', email: `svc_${RUN}_c@example.com`, password: 'integration-pass-1' });
  created.push(c.user.id);
  await prisma.user.update({ where: { id: a }, data: { role: 'admin' } });

  const stats: any = await admin.getStats();
  assert.ok(stats.users.total >= 3);

  const list: any = await admin.listUsers(1, 10, `svc_${RUN}_c@`);
  assert.equal(list.total, 1);
  assert.equal(list.users[0].email, `svc_${RUN}_c@example.com`);
  assert.ok(!('passwordHash' in list.users[0]));
  assert.equal((await admin.listUsers(1, 10, '%')).total, 0); // literal search: no user has a percent sign in the name or e-mail

  // promote B (audited), A cannot demote themselves, deactivating B revokes B's sessions
  const promoted: any = await admin.updateUser(a, b, { role: 'admin' });
  assert.equal(promoted.role, 'admin');
  const audit = await prisma.adminAuditLog.findFirst({ where: { adminId: a, action: 'user.update', targetId: b } });
  assert.ok(audit);
  assert.equal(audit!.workspaceId, a); // workspace default from admin_id

  await assert.rejects(admin.updateUser(a, a, { role: 'user' }), (e: any) => e.code === 'SELF_MODIFICATION_FORBIDDEN');
  await admin.updateUser(a, b, { isActive: false }); // deactivating B revokes B's sessions
  assert.equal(await prisma.refreshToken.count({ where: { userId: b } }), 0);
  assert.equal((await prisma.user.findUnique({ where: { id: b } }))!.isActive, false);
  // A is now the only ACTIVE admin (B was deactivated): nobody can demote A
  await assert.rejects(admin.updateUser(c.user.id, a, { role: 'user' }), (e: any) => e.code === 'LAST_ADMIN');
  await assert.rejects(admin.updateUser(a, '000000000000000000000000', { role: 'user' }), (e: any) => e.code === 'NOT_FOUND');
  // once another active admin exists, A may be demoted (by that admin)
  await prisma.user.update({ where: { id: c.user.id }, data: { role: 'admin' } });
  const demoted: any = await admin.updateUser(c.user.id, a, { role: 'user' });
  assert.equal(demoted.role, 'user');
});

test('admin: global food CRUD with audit entries; custom foods are unreachable', { skip }, async () => {
  const a = await register('foodadmin');
  const owner = await register('foodowner');
  const custom = await prisma.foodItem.create({ data: { name: `svc_${RUN} custom`, servingSize: '1', calories: 1, protein: 0, carbs: 0, fat: 0, isCustom: true, userId: owner } });
  const created1: any = await admin.createFood(a, { name: `svc_${RUN} global`, servingSize: '100g', calories: 100, protein: 5, carbs: 10, fat: 2 });
  assert.equal(created1.isCustom, undefined);
  const list: any = await admin.listFoods(1, 50, `svc_${RUN}`);
  assert.deepEqual(list.foods.map((f: any) => f.name), [`svc_${RUN} global`]); // custom one is not listed
  const updated: any = await admin.updateFood(a, created1.id ?? created1._id, { calories: 120 });
  assert.equal(updated.calories, 120);
  await assert.rejects(admin.updateFood(a, custom.id, { calories: 5 }), (e: any) => e.code === 'NOT_FOUND');
  await assert.rejects(admin.deleteFood(a, custom.id), (e: any) => e.code === 'NOT_FOUND');
  await admin.deleteFood(a, created1.id ?? created1._id);
  assert.equal(await prisma.foodItem.count({ where: { id: created1.id ?? created1._id } }), 0);
  assert.equal(await prisma.adminAuditLog.count({ where: { adminId: a, action: { startsWith: 'food.' } } }), 3);
});

test('routines and custom exercises and foods: create, list, update, ownership, delete', { skip }, async () => {
  const u = await register('crud');
  const other = await register('crud2');
  const r: any = await routines.createRoutine(u, '  Push  ', ' desc ', [{ exerciseName: 'Bench', targetMuscle: 'chest', sets: 3, targetReps: '8-12' }]);
  assert.equal(r.name, 'Push');
  assert.match(r.exercises[0]._id, /^[0-9a-f]{24}$/);
  assert.equal((await routines.getRoutinesByUser(u)).length, 1);
  assert.equal(await routines.getRoutineById(r._id, other), null); // not visible to others
  const upd: any = await routines.updateRoutine(r._id, u, { name: 'Pull', userId: 'hacker' } as any);
  assert.equal(upd.name, 'Pull');
  assert.equal(upd.userId, u);
  assert.equal(await routines.deleteRoutine(r._id, other), null);
  assert.ok(await routines.deleteRoutine(r._id, u));

  const ex: any = await exercises.createExercise({ name: ' My Curl ', userId: u, targetMuscle: 'biceps' });
  assert.equal(ex.name, 'My Curl');
  assert.ok((await exercises.getExercises(u, 'biceps')).some((e: any) => e._id === ex._id));
  assert.ok(!(await exercises.getExercises(other, 'biceps')).some((e: any) => e._id === ex._id)); // custom exercise is private
  assert.equal(await exercises.deleteExercise(ex._id, other), null);
  assert.ok(await exercises.deleteExercise(ex._id, u));

  const food: any = await foods.createCustomFood(u, { name: `svc_${RUN} shake`, servingSize: '1', calories: 200, protein: 30, carbs: 5, fat: 2 });
  assert.equal(food.isCustom, true);
  assert.equal((await foods.searchFoods(u, `svc_${RUN} shake`)).length, 1);
  assert.equal((await foods.searchFoods(other, `svc_${RUN} shake`)).length, 0);
  await assert.rejects(foods.deleteCustomFood(other, food._id), /not found/i);
  await foods.deleteCustomFood(u, food._id);
});

test('meals, sleep, measurements, workouts feed the daily summary, analytics and the weekly aggregate', { skip }, async () => {
  const u = await register('daily');
  await meals.createLog({ name: 'Oats', calories: 300, protein: 10, mealType: 'breakfast', time: '08:00 AM', date: TODAY, userId: u });
  await meals.createLog({ name: 'Rice', calories: 500, protein: 12.5, carbs: 80, mealType: 'lunch', time: '01:00 PM', date: TODAY, userId: u });
  const day: any = await meals.getLogsByDate(TODAY, u);
  assert.deepEqual([day.totalCalories, day.totalProtein, day.meals.length], [800, 22.5, 2]);

  const s: any = await sleep.upsertSleepLog({ date: TODAY, bedtime: '23:00', wakeTime: '07:00', userId: u });
  assert.equal(s.durationMinutes, 480);
  await sleep.upsertSleepLog({ date: TODAY, bedtime: '23:30', wakeTime: '07:00', quality: 5, userId: u });
  assert.equal(await prisma.sleepLog.count({ where: { userId: u } }), 1); // same day: updated, not duplicated
  assert.equal((await sleep.getSleepLogs(u, TODAY, TODAY)).length, 1);

  const m1: any = await measurements.upsertMeasurement(u, TODAY, { waistCm: 80, userId: 'x' } as any);
  const m2: any = await measurements.upsertMeasurement(u, TODAY, { waistCm: 79 });
  assert.equal(m1._id, m2._id);
  assert.equal(m2.waistCm, 79);
  assert.equal(m2.userId, u);

  const w: any = await workouts.createOrUpdateWorkout({ userId: u, date: TODAY, splitName: 'Push', muscleGroups: ['chest'], exercises: [{ exerciseName: 'Bench', targetMuscle: 'chest', sets: [{ setNumber: 1, weightKg: 60, reps: 8, completed: true }, { setNumber: 2, weightKg: 60, reps: 8, completed: false }] }] });
  assert.equal(w.totalVolumeKg, 480); // only the completed set counts
  const w2: any = await workouts.createOrUpdateWorkout({ userId: u, date: TODAY, splitName: 'Push+', exercises: [{ exerciseName: 'Bench', targetMuscle: 'chest', sets: [{ setNumber: 1, weightKg: 70, reps: 5, completed: true }] }] });
  assert.equal(w2._id, w._id);
  assert.equal(w2.totalVolumeKg, 350);
  assert.equal(await prisma.workoutLog.count({ where: { userId: u } }), 1);

  const sum: any = await summary.getSummaryByDate(TODAY, u);
  assert.equal(sum.nutrition.totalCalories, 800);
  assert.equal(sum.sleep.logged, true);
  assert.equal(sum.strength.workoutCompleted, true);
  assert.equal(sum.strength.exercisesCount, 1);
  assert.equal(sum.hydration.totalWater, 0);

  const dash: any = await analytics.getAnalyticsDashboard(u, 7, 'UTC');
  assert.equal(dash.totalWorkouts, 1);
  assert.ok(dash.avgCalories >= 0);
  const user = await prisma.user.findUnique({ where: { id: u } });
  const agg: any = await loadAggregate({ ...user, _id: u }, TODAY, 7);
  assert.ok(agg);
  const due = await reminders.getDue({ ...user, _id: u, timezone: 'UTC' });
  assert.ok(Array.isArray(due));
});

test('profile and goals: changing the goal writes history; progress and recipes round-trip', { skip }, async () => {
  const u = await register('goals');
  const future = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const p: any = await profile.updateProfile(u, { goal: 'lose_weight', targetWeightKg: 70, targetDate: future, currentWeightKg: 80, heightCm: 180, dob: '1990-01-01', gender: 'male' });
  assert.equal(p.goal, 'lose_weight');
  assert.ok(!('passwordHash' in p));
  const hist = await goals.getGoalHistory(u);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].startWeightKg, 80);
  const prog: any = await goals.getGoalProgress({ ...p, _id: u, id: u });
  assert.ok(prog);
  await assert.rejects(profile.updateProfile(u, { targetDate: '2001-01-01' }), (e: any) => e.code === 'VALIDATION_ERROR');
  const onboarded: any = await profile.completeOnboarding(u, { gender: 'male', heightCm: 180, currentWeightKg: 80, dob: '1990-01-01', activityLevel: 'moderately_active', goal: 'maintain_weight' });
  assert.equal(onboarded.user.onboardingComplete, true);
  assert.ok(onboarded.tdeeData.tdee > 1500);

  const rec: any = await recipes.createRecipe(u, { name: 'Bowl', ingredients: [{ name: 'Oats', servingSize: '40g', quantity: 1, calories: 150, protein: 5, carbs: 27, fat: 3 }] });
  assert.equal(rec.totalCalories, 150);
  const got: any = await recipes.getRecipeById(u, rec._id);
  assert.equal(got.ingredients.length, 1);
  const upd: any = await recipes.updateRecipe(u, rec._id, { ingredients: [{ name: 'Oats', servingSize: '40g', quantity: 1, calories: 150, protein: 5, carbs: 27, fat: 3 }, { name: 'Milk', servingSize: '1 cup', quantity: 1, calories: 100, protein: 8, carbs: 12, fat: 4 }] });
  assert.equal(upd.totalCalories, 250); // totals are the sum of the ingredients' calories
  assert.equal(upd.ingredients.length, 2);
  assert.match(upd.ingredients[1]._id, /^[0-9a-f]{24}$/);
  await recipes.deleteRecipe(u, rec._id);
  await assert.rejects(recipes.getRecipeById(u, rec._id), /not found/i);
});

// Regressions found by the review of the PostgreSQL port
test('a plan save based on a stale read is refused instead of overwriting the newer plan', { skip }, async () => {
  const u = await register('planrace');
  await savePlan(newPlan({ userId: u, programName: 'first' }));
  const a = (await loadPlan(u))!;
  const b = (await loadPlan(u))!;
  await new Promise((r) => setTimeout(r, 10));
  b.programName = 'from B';
  await savePlan(b);
  a.programName = 'from A';
  await assert.rejects(savePlan(a), (e: any) => e.statusCode === 409);
  assert.equal((await loadPlan(u))!.programName, 'from B');
  await new Promise((r) => setTimeout(r, 10));
  b.programName = 'B again'; // the same object can be saved again after its own save
  await savePlan(b);
  assert.equal((await loadPlan(u))!.programName, 'B again');
});

test('a set without `completed` counts as completed, as it did with the Mongoose default', { skip }, async () => {
  const u = await register('setdefault');
  const saved: any = await workouts.createOrUpdateWorkout({ userId: u, date: '2026-03-02', exercises: [{ exerciseName: 'Row', sets: [{ setNumber: 1, weightKg: 60, reps: 10 }] }] });
  assert.equal(saved.totalVolumeKg, 600);
  assert.equal(saved.exercises[0].sets[0].completed, true);
});

test('with two workout rows on one day, reads keep returning the older row after it is updated', { skip }, async () => {
  const u = await register('sameday');
  const a = await prisma.workoutLog.create({ data: { userId: u, date: '2026-03-03', splitName: 'A', createdAt: new Date('2026-03-03T08:00:00Z') } });
  await prisma.workoutLog.create({ data: { userId: u, date: '2026-03-03', splitName: 'B', createdAt: new Date('2026-03-03T09:00:00Z') } });
  await prisma.workoutLog.update({ where: { id: a.id }, data: { notes: 'moves the tuple' } });
  assert.equal(((await workouts.getWorkouts(u, '2026-03-03')) as any).id, a.id);
});

test('API documents do not expose workspaceId, and search omits a missing brand instead of sending null', { skip }, async () => {
  const u = await register('shape');
  const recipe: any = await recipes.createRecipe(u, { name: 'Shape', ingredients: [{ name: 'x', calories: 1, protein: 1, carbs: 1, fat: 1, quantity: 1, servingSize: '1' }] });
  assert.ok(!('workspaceId' in recipe));
  await prisma.foodItem.create({ data: { userId: u, name: 'zzqshapefood', servingSize: '1', calories: 1, protein: 1, carbs: 1, fat: 1, isCustom: true } });
  const found: any = JSON.parse(JSON.stringify(await globalSearch(u, 'zzqshapefood')));
  assert.equal(found.foods.length, 1);
  assert.ok(!('brand' in found.foods[0]));
});

test('names are trimmed on write and a blank name is rejected', { skip }, async () => {
  const u = await register('trim');
  const recipe: any = await recipes.createRecipe(u, { name: '  Oat bowl  ', ingredients: [{ name: 'x', calories: 1, protein: 1, carbs: 1, fat: 1, quantity: 1, servingSize: '1' }] });
  assert.equal(recipe.name, 'Oat bowl');
  await assert.rejects(profile.updateProfile(u, { name: '    ' }), (e: any) => e.statusCode === 400);
  assert.equal((await prisma.user.findUnique({ where: { id: u } }))!.name, 'Svc trim');
});

// Safety of the person, progression without weights and account rules
test('underweight: weight loss and lower targets are refused, a true weigh-in is saved and followed by the profile', { skip }, async () => {
  const u = await register('thin');
  const body = { gender: 'male', heightCm: 172, currentWeightKg: 50, dob: '2003-01-01', activityLevel: 'lightly_active' };
  await assert.rejects(profile.completeOnboarding(u, { ...body, goal: 'lose_weight' }), (e: any) => e.statusCode === 400 && /underweight/.test(e.message));
  const ok: any = await profile.completeOnboarding(u, { ...body, goal: 'gain_weight' });
  assert.ok(ok.user.calorieDailyTarget > ok.tdeeData.tdee);
  await assert.rejects(profile.updateProfile(u, { goal: 'lose_weight', targetWeightKg: 35 }), (e: any) => e.statusCode === 400);
  await assert.rejects(profile.updateProfile(u, { targetWeightKg: 35 }), (e: any) => /underweight/.test(e.message));
  await assert.rejects(profile.updateProfile(u, { calorieDailyTarget: 1270 }), (e: any) => /kcal/.test(e.message));
  await weight.upsertLog({ userId: u, date: '2026-03-01', weight: 49 });
  await weight.upsertLog({ userId: u, date: '2026-02-01', weight: 48 }); // an older day does not change the profile
  assert.equal((await prisma.user.findUnique({ where: { id: u } }))!.currentWeightKg, 49);
  await assert.rejects(weight.upsertLog({ userId: u, date: '2026-03-02', weight: 500 }), (e: any) => e.statusCode === 400);

  // a row from before the rules: the low target is not used, and no target weight is made up
  await prisma.user.update({ where: { id: u }, data: { calorieDailyTarget: -200, goal: 'lose_weight', targetWeightKg: null } });
  const sum: any = await summary.getSummaryByDate('2026-03-01', u);
  assert.ok(sum.nutrition.calorieGoal > 1500);
  assert.equal(sum.bodyMetrics.targetWeight, null);
  assert.match(sum.bodyMetrics.notice, /underweight/);
});

test('a bodyweight session changes the next target; loading a day is not a finished workout', { skip }, async () => {
  const u = await register('progress');
  await planner.configurePlan(u, { maxPushups: 6 } as any);
  let plan = await planner.getUserPlan(u);
  assert.deepEqual(plan.schedule.map((d) => d.dayName), ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  const NAME = 'Push-Ups (Standard / Deficit)';
  const target = () => plan.schedule[0].exercises.find((e) => e.exerciseName === NAME)?.targetReps;
  assert.equal(target(), 4);
  const day = '2026-03-02'; // a Monday
  const loaded: any = await planner.activatePlannedDay(u, 1, day);
  let sum: any = await summary.getSummaryByDate(day, u);
  assert.deepEqual([sum.strength.workoutCompleted, sum.strength.exercisesCount, sum.strength.plannedExercisesCount], [false, 0, loaded.exercises.length]);

  const exercises = loaded.exercises.map((e: any) => (e.exerciseName === NAME ? { ...e, sets: e.sets.map((x: any) => ({ ...x, completed: true })) } : e));
  for (let i = 0; i < 2; i++) await workouts.createOrUpdateWorkout({ userId: u, date: day, splitName: 'A', exercises });
  plan = await planner.getUserPlan(u);
  assert.equal(target(), 5); // once, although saved twice
  assert.match(plan.dailyAdaptations[0].reason, /Next time/);
  sum = await summary.getSummaryByDate(day, u);
  assert.deepEqual([sum.strength.exercisesCount, sum.strength.completedSets, sum.strength.totalReps], [1, 3, 12]);

  // the answer about strength is kept when the plan is generated again without it
  await planner.configurePlan(u, { daysPerWeek: 4 } as any);
  assert.equal((await planner.getUserPlan(u)).preferences.maxPushups, 6);
  await assert.rejects(planner.activatePlannedDay(u, 7), (e: any) => e.statusCode === 400);
  assert.equal((await workouts.getSchedule(u, '2026-03-01')).today.isRestDay, true);
  assert.equal((await workouts.getSchedule(u, day)).today.isRestDay, false);
});

test('saving a workout twice at once keeps one, and a save from an outdated page does not overwrite', { skip }, async () => {
  const u = await register('double');
  const day = '2026-03-02';
  const body = (reps: number) => ({ userId: u, date: day, splitName: 'A', exercises: [{ exerciseName: 'Row', targetMuscle: 'back', sets: [{ setNumber: 1, weightKg: 0, reps, completed: true }] }] });
  await Promise.all(Array.from({ length: 5 }, () => workouts.createOrUpdateWorkout({ ...body(5), baseUpdatedAt: null })));
  assert.equal(await prisma.workoutLog.count({ where: { userId: u } }), 1);
  const seen: any = await workouts.getWorkouts(u, day);
  const base = seen.updatedAt.toISOString();
  await new Promise((r) => setTimeout(r, 5));
  await workouts.createOrUpdateWorkout({ ...body(8), baseUpdatedAt: base });
  await assert.rejects(workouts.createOrUpdateWorkout({ ...body(3), baseUpdatedAt: base }), (e: any) => e.code === 'WORKOUT_CHANGED');
  assert.equal(((await workouts.getWorkouts(u, day)) as any).exercises[0].sets[0].reps, 8);
});

test('changing the password ends the other sessions and keeps this one; sign out everywhere ends all', { skip }, async () => {
  const email = `svc_${RUN}_pw@example.com`;
  const first: any = await authService.register({ name: 'Svc Pw', email, password: 'integration-pass-1' });
  created.push(first.user.id);
  await assert.rejects(authService.changePassword(first.user.id, 'wrong', 'a brand new one'), (e: any) => e.code === 'WRONG_PASSWORD');
  await assert.rejects(authService.changePassword(first.user.id, 'integration-pass-1', 'integration-pass-1'), (e: any) => e.statusCode === 400);
  const next = await authService.changePassword(first.user.id, 'integration-pass-1', 'a brand new one');
  await assert.rejects(authService.refresh(first.refreshToken), (e: any) => e.statusCode === 401);
  assert.ok((await authService.refresh(next.refreshToken)).accessToken);
  await assert.rejects(authService.login({ email, password: 'integration-pass-1' }), (e: any) => e.code === 'INVALID_CREDENTIALS');
  const again: any = await authService.login({ email, password: 'a brand new one' });
  await authService.logoutEverywhere(first.user.id);
  await assert.rejects(authService.refresh(again.refreshToken), (e: any) => e.statusCode === 401);
});

test('a custom food needs only its name, serving and calories', { skip }, async () => {
  const u = await register('food');
  const food: any = await foods.createCustomFood(u, { name: `svc_${RUN} dosa`, servingSize: '1', calories: 130 });
  assert.deepEqual([food.protein, food.carbs, food.fat], [0, 0, 0]);
});

test('a meal can be corrected by its owner only', { skip }, async () => {
  const u = await register('mealedit');
  const other = await register('mealother');
  const m: any = await meals.createLog({ name: 'Rice', calories: 300, mealType: 'lunch', time: '01:00 PM', date: TODAY, userId: u });
  assert.equal(await meals.updateLog(m._id, other, { calories: 1 }), null);
  const changed: any = await meals.updateLog(m._id, u, { calories: 350, name: 'Rice and dal' });
  assert.deepEqual([changed.calories, changed.name, changed.date], [350, 'Rice and dal', TODAY]);
});

test('a weigh-in in the future is refused, an old stored one is ignored, and deleting the newest goes back to the one before', { skip }, async () => {
  const u = await register('weighins');
  const plus = (n: number) => new Date(Date.parse(TODAY) + n * 86400000).toISOString().slice(0, 10);
  const current = async () => (await prisma.user.findUnique({ where: { id: u } }))!.currentWeightKg;
  await weight.upsertLog({ userId: u, date: plus(-1), weight: 70 });
  await assert.rejects(weight.upsertLog({ userId: u, date: plus(2), weight: 60 }), (e: any) => e.statusCode === 400 && /future/.test(e.message));
  await prisma.weightLog.create({ data: { userId: u, date: plus(12), weight: 60 } }); // saved by an older version
  const latest: any = await weight.upsertLog({ userId: u, date: TODAY, weight: 71 });
  assert.equal(await current(), 71);
  await profile.updateProfile(u, { targetWeightKg: 65, heightCm: 172 });
  assert.equal((await goals.getGoalProgress({ id: u, timezone: 'UTC' })).currentWeightKg, 71);
  await weight.deleteLog(latest._id, u);
  assert.equal(await current(), 70);
});

test('a plan day takes at most 30 exercises and the history of a plan stays short', { skip }, async () => {
  const u = await register('planlimits');
  await planner.saveCustomPlan(u, { schedule: [{ dayNumber: 1, dayName: 'Monday', isRestDay: false, title: 'A', focus: '', targetMuscles: [], estimatedDurationMinutes: 45, exercises: [] }] });
  const exercise = { exerciseName: 'Bodyweight Air Squat', targetMuscle: 'legs', equipment: 'bodyweight', targetSets: 3, targetReps: 10, restSeconds: 60 };
  for (let i = 0; i < 30; i++) await planner.addExerciseToDay(u, 1, exercise);
  await assert.rejects(planner.addExerciseToDay(u, 1, exercise), (e: any) => e.statusCode === 400 && /at most 30/.test(e.message));
  await planner.removeExerciseFromDay(u, 1, 0);
  const plan = (await loadPlan(u))!;
  assert.deepEqual([plan.schedule[0].exercises.length, plan.dailyAdaptations.length], [29, 30]);
  assert.match(plan.dailyAdaptations[0].reason, /Removed/);
});

test('a workout note about pain: nothing for that part gets harder, neither the plan nor the weight to suggest', { skip }, async () => {
  const u = await register('painnote');
  const SQUAT = 'Dumbbell Goblet Squat', PRESS = 'Dumbbell Floor Press';
  const day = '2026-03-02';
  const planned = (exerciseName: string, targetMuscle: string): any => ({ exerciseName, targetMuscle, equipment: 'dumbbell', targetSets: 1, targetReps: 10, suggestedWeightKg: 10, restSeconds: 60 });
  const plan = newPlan({ userId: u, preferences: planner.DEFAULT_PREFERENCES, dailyAdaptations: [], schedule: [{ dayNumber: 1, dayName: 'Monday', isRestDay: false, title: 'A', focus: '', targetMuscles: [], estimatedDurationMinutes: 30, exercises: [planned(SQUAT, 'legs'), planned(PRESS, 'chest')] }] } as any);
  await savePlan(plan);
  await prisma.userInventory.upsert({ where: { userId: u }, create: { userId: u, equipment: [{ type: 'dumbbell', name: 'Dumbbells', id: 'db1', availableWeightsKg: [10, 12, 14] }] as any, confirmed: true, workingWeights: [] }, update: {} });
  const exercises = [SQUAT, PRESS].map((exerciseName) => ({ exerciseName, targetMuscle: 'x', sets: [{ setNumber: 1, weightKg: 12, reps: 20, rpe: 6, completed: true }] }));
  await workouts.createOrUpdateWorkout({ userId: u, date: day, splitName: 'A', notes: 'knee pain in the last set', exercises });
  const weights = (await prisma.userInventory.findUnique({ where: { userId: u } }))!.workingWeights as any[];
  assert.deepEqual(weights.map((w) => w.exerciseName), [PRESS]);
  const after = await planner.adaptPlanDaily(u, day, true);
  const squat = after.schedule.flatMap((d) => d.exercises).find((e) => e.exerciseName === SQUAT)!;
  assert.deepEqual([squat.suggestedWeightKg, squat.targetReps], [10, 10]);
  assert.match(after.dailyAdaptations.find((a) => a.exerciseName === SQUAT)!.reason, /noted pain/);
});

test('sleep saved without a rating is "not rated", a rating is kept until it is changed or taken away', { skip }, async () => {
  const u = await register('unrated');
  const night = { date: TODAY, bedtime: '23:00', wakeTime: '07:00', userId: u };
  const first: any = await sleep.upsertSleepLog(night);
  assert.deepEqual([first.quality, first.recoveryScore], [0, 100]); // judged by its length alone
  assert.equal((await sleep.upsertSleepLog({ ...night, quality: 2 })).quality, 2);
  assert.equal((await sleep.upsertSleepLog({ ...night, bedtime: '22:30' })).quality, 2);
  assert.equal((await sleep.upsertSleepLog({ ...night, quality: 0 })).quality, 0);
});

test('rating a night well never costs points', () => {
  for (const minutes of [240, 400, 480, 600]) {
    const unrated = sleep.calculateRecoveryScore(minutes, 0);
    for (const q of [4, 5]) assert.ok(sleep.calculateRecoveryScore(minutes, q) >= unrated, `${minutes} min, rated ${q}`);
    for (const q of [2, 3, 4, 5]) assert.ok(sleep.calculateRecoveryScore(minutes, q) >= sleep.calculateRecoveryScore(minutes, q - 1));
  }
});

test('measurements can be deleted by their owner only', { skip }, async () => {
  const u = await register('measure');
  const other = await register('measureother');
  const m: any = await measurements.upsertMeasurement(u, TODAY, { waistCm: 80 });
  assert.equal(await measurements.deleteMeasurement(m._id, other), null);
  assert.equal((await measurements.getMeasurementsByUser(u)).length, 1);
  assert.equal((await measurements.deleteMeasurement(m._id, u)).waistCm, 80);
  assert.deepEqual(await measurements.getMeasurementsByUser(u), []);
});

test('the session after a pain note is loaded easier, and the normal one comes back after it went well', { skip }, async () => {
  const u = await register('eased');
  const SQUAT = 'Dumbbell Goblet Squat', PRESS = 'Dumbbell Floor Press';
  const planned = (exerciseName: string, targetMuscle: string): any => ({ exerciseName, targetMuscle, equipment: 'dumbbell', targetSets: 3, targetReps: 10, suggestedWeightKg: 14, restSeconds: 60 });
  await savePlan(newPlan({ userId: u, preferences: planner.DEFAULT_PREFERENCES, dailyAdaptations: [], schedule: [{ dayNumber: 1, dayName: 'Monday', isRestDay: false, title: 'A', focus: '', targetMuscles: [], estimatedDurationMinutes: 30, exercises: [planned(SQUAT, 'legs'), planned(PRESS, 'chest')] }] } as any));
  await prisma.userInventory.upsert({ where: { userId: u }, create: { userId: u, equipment: [{ type: 'dumbbell', name: 'Dumbbells', id: 'db1', availableWeightsKg: [8, 10, 14] }] as any, confirmed: true, workingWeights: [] }, update: {} });
  const load = async (date: string): Promise<any[]> => { await planner.activatePlannedDay(u, 1, date); return (await prisma.workoutLog.findFirst({ where: { userId: u, date } }))!.exercises as any[]; };
  const finish = (date: string, exercises: any[], notes = '') => workouts.createOrUpdateWorkout({ userId: u, date, splitName: 'A', notes, exercises: exercises.map((e) => ({ ...e, sets: e.sets.map((x: any) => ({ ...x, completed: true })) })) });
  const shape = (exercises: any[]) => exercises.map((e) => [e.exerciseName, e.sets.length, e.sets[0].reps, e.sets[0].weightKg, !!e.eased]);
  const normal = [[SQUAT, 3, 10, 14, false], [PRESS, 3, 10, 14, false]];

  const first = await load('2026-03-02');
  assert.deepEqual(shape(first), normal);
  await finish('2026-03-02', first, 'twisted my ankle on the stairs');
  const second = await load('2026-03-04');
  assert.deepEqual(shape(second), [[SQUAT, 2, 5, 8, true], normal[1]]);
  assert.match(second[0].eased.note, /noted pain or an injury.*comes back/);
  await finish('2026-03-04', second);
  assert.deepEqual(shape(await load('2026-03-06')), normal);
});

test('Analytics and Reports give the same averages for the same week', { skip }, async () => {
  const u = await register('sameweek');
  const plus = (n: number) => new Date(Date.parse(TODAY) + n * 86400000).toISOString().slice(0, 10);
  const meal = (date: string, calories: number, protein?: number) => meals.createLog({ name: 'x', calories, protein, mealType: 'lunch', time: '01:00 PM', date, userId: u });
  await meal(TODAY, 852.4, 72.2);
  await meal(plus(-1), 300.3);
  await meal(plus(-7), 5000, 500); // the day before the week began
  const dash: any = await analytics.getAnalyticsDashboard(u, 7, 'UTC');
  const user = await prisma.user.findUnique({ where: { id: u } });
  const agg: any = await loadAggregate({ ...user, _id: u }, TODAY, 7);
  assert.deepEqual([dash.avgProtein, dash.avgCalories, dash.proteinDays, dash.calorieDays], [72, 576, 1, 2]);
  assert.deepEqual([agg.avgProteinG, agg.avgCalories, agg.loggedDays.protein, agg.loggedDays.nutrition], [72, 576, 1, 2]);
  assert.equal(dash.dailyStats.length, 7);
});

test('deleting the only weigh-in takes its value back out of the profile', { skip }, async () => {
  const current = async (u: string) => (await prisma.user.findUnique({ where: { id: u } }))!.currentWeightKg;
  const a = await register('onlyweighin');
  await profile.updateProfile(a, { currentWeightKg: 72, targetWeightKg: 68, heightCm: 175 });
  const typo: any = await weight.upsertLog({ userId: a, date: TODAY, weight: 172 });
  assert.equal(await current(a), 172);
  assert.equal((await weight.deleteLog(typo._id, a)).currentWeightKg, 72); // what the profile said before
  assert.equal(await current(a), 72);

  const b = await register('onlyweighin2');
  const only: any = await weight.upsertLog({ userId: b, date: TODAY, weight: 90 });
  assert.equal((await weight.deleteLog(only._id, b)).currentWeightKg, null); // nothing else is known
  assert.equal(await current(b), null);

  const later: any = await weight.upsertLog({ userId: b, date: TODAY, weight: 90 });
  await profile.updateProfile(b, { currentWeightKg: 80 }); // corrected by hand since: that stays
  await weight.deleteLog(later._id, b);
  assert.equal(await current(b), 80);
});
