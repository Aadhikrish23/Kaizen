// Rehearsal of the one-time MongoDB -> PostgreSQL importer against a throwaway mongod with documents shaped like the old
// Mongoose models wrote them (including legacy quirks). Needs MONGO_TEST_URI and an EMPTY database in DATABASE_URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { MongoClient, ObjectId } from 'mongodb';
import { prisma, disconnectDb } from '../../src/config/prisma';
import { runImport } from '../../src/scripts/importMongo';
import * as authService from '../../src/features/auth/auth.service';

const mongoUri = process.env.MONGO_TEST_URI;
const skip = (!mongoUri && 'MONGO_TEST_URI not set (no mongod found)') || (!process.env.DATABASE_URL && 'DATABASE_URL not set');

const oid = () => new ObjectId();
const at = (s: string) => new Date(s);
const U1 = oid(), U2 = oid(), U3 = oid(), GHOST = oid();
const EX1 = oid(), FOOD1 = oid();
const T = at('2026-03-01T10:00:00Z');

test.after(async () => { await disconnectDb(); });

test('rehearsal: dry run rolls back, the real run imports, verifies and keeps ids; Mongo is untouched', { skip }, async (t) => {
  const hash = await bcrypt.hash('legacy-password-1', 4);
  const client = new MongoClient(mongoUri!);
  await client.connect();
  t.after(() => client.close());
  const db = client.db(`kaizen_import_${Date.now().toString(36)}`);
  const uri = `${mongoUri!.replace(/\/[^/]*$/, '')}/${db.databaseName}`;
  const ins = (name: string, docs: any[]) => db.collection(name).insertMany(docs);
  const ts = { createdAt: T, updatedAt: T, __v: 0 };

  await ins('users', [
    { _id: U1, email: 'Legacy@Example.com', passwordHash: hash, name: ' Legacy User ', role: 'user', ...ts }, // upper-case email, no isActive
    { _id: U2, email: 'admin@example.com', passwordHash: hash, name: 'Admin', role: 'admin', isActive: false, timezone: 'Asia/Kolkata', dob: at('1990-05-05T00:00:00Z'), calorieDailyTarget: 2200, ...ts },
    { _id: U3, email: 'empty@example.com', passwordHash: hash, name: 'Empty', ...ts },
  ]);
  await ins('refreshtokens', [
    { _id: oid(), tokenHash: 'a'.repeat(64), user: U1, expiresAt: at('2099-01-01T00:00:00Z'), ...ts },
    { _id: oid(), tokenHash: 'b'.repeat(64), user: U1, expiresAt: at('2020-01-01T00:00:00Z'), ...ts }, // expired
    { _id: oid(), tokenHash: 'c'.repeat(64), user: U1, expiresAt: at('2099-01-01T00:00:00Z'), revokedAt: T, ...ts }, // revoked
    { _id: oid(), tokenHash: 'd'.repeat(64), user: GHOST, expiresAt: at('2099-01-01T00:00:00Z'), ...ts }, // orphan
  ]);
  await ins('exercises', [
    { _id: EX1, name: 'Bench Press', targetMuscle: 'chest', equipment: 'barbell', secondaryMuscles: ['triceps'], formTips: ['Keep back flat'], fatigueCost: 3, ...ts },
    { _id: oid(), name: 'Squat', targetMuscle: 'legs', equipment: 'barbell', userId: null, ...ts },
    { _id: oid(), name: 'My Move', targetMuscle: 'core', equipment: 'bodyweight', userId: U1, ...ts },
  ]);
  await ins('fooditems', [
    { _id: FOOD1, name: 'Oats', servingSize: '40 g', calories: 150, protein: 5, carbs: 27, fat: 3, isCustom: false, source: 'local', ...ts },
    { _id: oid(), name: 'My Shake', servingSize: '1', calories: 200, protein: 30, carbs: 5, fat: 2, isCustom: true, userId: U1, ...ts },
    { _id: oid(), name: 'Ghost Food', servingSize: '1', calories: 1, protein: 1, carbs: 1, fat: 1, isCustom: true, userId: GHOST, ...ts }, // orphan
  ]);
  await ins('userprogresses', [{ _id: oid(), userId: U1, xp: 30, level: 1, currentStreak: 1, longestStreak: 2, lastActiveDate: '2026-03-01', achievements: [{ key: 'first_meal', unlockedAt: T }], ...ts }]);
  await ins('xpevents', [
    { _id: oid(), userId: U1, type: 'meal', date: '2026-03-01', dedupeKey: 'meal:2026-03-01', xp: 10, refId: String(oid()), createdAt: T, __v: 0 },
    { _id: oid(), userId: U1, type: 'weight', date: '2026-03-01', dedupeKey: 'weight:2026-03-01', xp: 20, createdAt: T, __v: 0 },
  ]);
  await ins('goalhistories', [{ _id: oid(), userId: U1, goal: 'lose_weight', targetWeightKg: 70, targetDate: '2026-09-01', startWeightKg: null, changed: ['goal'], createdAt: T, __v: 0 }]);
  await ins('userinventories', [{ _id: oid(), userId: U1, equipment: [{ id: 'db1', type: 'dumbbell', name: 'Dumbbells', availableWeightsKg: [5, 10], barbellWeightKg: 20 }], workingWeights: [{ exerciseName: 'Bench Press', exerciseId: String(EX1), currentWeightKg: 60, targetReps: 8, lastUsedDate: '2026-03-01', history: [{ date: '2026-03-01', weightKg: 60, reps: 8, rpe: 8 }] }], ...ts }]); // legacy: no `confirmed`
  await ins('meallogs', [
    { _id: oid(), userId: U1, name: 'Oats', calories: 150, protein: 5, carbs: 27, fat: 3, mealType: 'breakfast', time: '08:00 AM', date: '2026-03-01', clientRequestId: 'req-meal-0001', ...ts },
    { _id: oid(), userId: U1, name: 'Rice', calories: 300.5, mealType: 'lunch', time: '01:00 PM', date: '2026-03-01', ...ts },
    { _id: oid(), name: 'Orphan meal', calories: 999, mealType: 'snack', time: '03:00 PM', date: '2026-03-01', ...ts }, // no userId at all
  ]);
  await ins('measurementlogs', [
    { _id: oid(), userId: U1, date: '2026-03-01', waistCm: 80, ...ts, updatedAt: at('2026-03-01T09:00:00Z') },
    { _id: oid(), userId: U1, date: '2026-03-01', waistCm: 79, ...ts, updatedAt: at('2026-03-01T12:00:00Z') }, // legacy duplicate (newer wins)
  ]);
  await ins('recipes', [{ _id: oid(), userId: U1, name: 'Oat Bowl', description: 'Quick', ingredients: [{ _id: oid(), foodId: FOOD1, name: 'Oats', servingSize: '40 g', quantity: 1, calories: 150, protein: 5, carbs: 27, fat: 3 }], totalCalories: 150, totalProtein: 5, totalCarbs: 27, totalFat: 3, instructions: ['Mix', 'Eat'], servings: 1, ...ts }]);
  await ins('reminderprefs', [{ _id: oid(), userId: U1, reminders: [{ type: 'water', enabled: true, times: ['09:00'], days: [1, 2, 3] }], quietHours: { enabled: true, start: '22:00', end: '07:00' }, ...ts }]);
  await ins('workoutroutines', [{ _id: oid(), userId: U1, name: 'Push', exercises: [{ _id: oid(), exerciseId: EX1, exerciseName: 'Bench Press', targetMuscle: 'chest', sets: 3, targetReps: '8-12' }], ...ts }]);
  await ins('sleeplogs', [{ _id: oid(), userId: U1, date: '2026-03-01', bedtime: '23:00', wakeTime: '07:00', durationMinutes: 480, quality: 4, cyclesCount: 5.3, ...ts }]);
  await ins('waterlogs', [
    { _id: oid(), userId: U1, amount: 250, time: '08:30 AM', date: '2026-03-01', ...ts },
    { _id: oid(), userId: U1, amount: 500, time: '12:30 PM', date: '2026-03-01', ...ts },
  ]);
  await ins('weightlogs', [{ _id: oid(), userId: U1, weight: 72.4, date: '2026-03-01', notes: 'morning', ...ts }]);
  await ins('workoutlogs', [{ _id: oid(), userId: U1, date: '2026-03-01', splitName: 'Push', muscleGroups: ['chest'], exercises: [{ exerciseId: EX1, exerciseName: 'Bench Press', targetMuscle: 'chest', sets: [{ setNumber: 1, weightKg: 60, reps: 8, completed: true }] }], totalVolumeKg: 480, ...ts }]);
  await ins('userworkoutplans', [{ _id: oid(), userId: U1, programName: 'Custom', preferences: { daysPerWeek: 3, sessionDurationMinutes: 45 }, schedule: [{ dayNumber: 1, dayName: 'Monday', title: 'Push', focus: 'Chest', exercises: [{ exerciseName: 'Bench Press', targetMuscle: 'chest', equipment: 'barbell' }] }], dailyAdaptations: [], adherenceRate: 100, ...ts }]);
  await ins('adminauditlogs', [{ _id: oid(), adminId: U2, action: 'user.update', targetType: 'user', targetId: String(U1), before: null, after: { isActive: true }, createdAt: T, __v: 0 }]);
  await ins('sessions', [{ _id: oid(), junk: true }]); // not a Kaizen collection

  const mongoBefore = JSON.stringify(await Promise.all((await db.listCollections().toArray()).map(async (c) => [c.name, await db.collection(c.name).countDocuments()])));

  // 1. Dry run: everything is checked, then rolled back
  const dry = await runImport(uri, { dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(await prisma.user.count(), 0, 'dry run must leave PostgreSQL empty');

  // 2. A wrong or empty source must not look like a successful import
  const base = mongoUri!.replace(/\/[^/]*$/, '');
  await assert.rejects(runImport(base, { dryRun: true }), /database name/);
  await assert.rejects(runImport(`${base}/kaizen_no_such_database`, { dryRun: true }), /no users/);
  // ...and rows that would be left behind stop a real run until the operator has seen them
  await assert.rejects(runImport(uri, { dryRun: false }), /--allow-skips/);
  assert.equal(await prisma.user.count(), 0);

  // 3. Real run
  const rep = await runImport(uri, { dryRun: false, allowSkips: true });
  assert.equal(rep.ok, true);
  const c = rep.collections;
  assert.deepEqual([c.User.source, c.User.inserted], [3, 3]);
  assert.deepEqual([c.RefreshToken.source, c.RefreshToken.inserted, c.RefreshToken.skipped.expired_or_revoked, c.RefreshToken.skipped.orphan], [4, 1, 2, 1]);
  assert.deepEqual([c.FoodItem.inserted, c.FoodItem.skipped.orphan], [2, 1]);
  assert.deepEqual([c.MealLog.inserted, c.MealLog.skipped.orphan], [2, 1]);
  assert.deepEqual([c.MeasurementLog.inserted, c.MeasurementLog.skipped.duplicate], [1, 1]);
  assert.deepEqual(rep.ignoredCollections, ['sessions']);
  assert.equal(rep.workspaces, 3);
  assert.ok(rep.checksums['mealLog.calories'].database === 450.5);

  // ids kept; legacy values normalised
  const u1 = await prisma.user.findUnique({ where: { id: String(U1) } });
  assert.equal(u1?.email, 'legacy@example.com');
  assert.equal(u1?.name, 'Legacy User');
  assert.equal(u1?.isActive, true); // legacy: no field means active
  const u2 = await prisma.user.findUnique({ where: { id: String(U2) } });
  assert.deepEqual([u2?.role, u2?.isActive, u2?.timezone, u2?.calorieDailyTarget], ['admin', false, 'Asia/Kolkata', 2200]);
  assert.equal((await prisma.user.findUnique({ where: { id: String(U3) } }))?.timezone, 'UTC'); // column default
  // workspace_id came from the database
  assert.equal((await prisma.mealLog.findFirst({ where: { clientRequestId: 'req-meal-0001' } }))?.workspaceId, String(U1));
  // newest duplicate wins
  assert.equal((await prisma.measurementLog.findFirst({ where: { userId: String(U1) } }))?.waistCm, 79);
  // nested documents: ObjectIds become strings, sub-document ids are kept
  const recipe: any = await prisma.recipe.findFirst();
  assert.equal(recipe.ingredients[0].foodId, String(FOOD1));
  assert.match(recipe.ingredients[0]._id, /^[0-9a-f]{24}$/);
  const w: any = await prisma.workoutLog.findFirst();
  assert.equal(w.exercises[0].exerciseId, String(EX1));
  const inv: any = await prisma.userInventory.findFirst();
  assert.equal(inv.confirmed, null); // legacy: unset counts as confirmed (see inventoryNeedsSetup)
  const plan: any = await prisma.userWorkoutPlan.findFirst();
  assert.equal(plan.preferences.durationPolicy, 'approximate_target'); // schema default applied to a legacy plan
  assert.equal(plan.schedule[0].exercises[0].targetSets, 3);
  const progress: any = await prisma.userProgress.findFirst();
  assert.equal(progress.achievements[0].key, 'first_meal');
  assert.equal(new Date(progress.achievements[0].unlockedAt).toISOString(), T.toISOString());
  const audit = await prisma.adminAuditLog.findFirst();
  assert.equal(audit?.before, null);

  // an imported user can sign in with their old password, and the old refresh token row works
  const login: any = await authService.login({ email: 'LEGACY@example.com', password: 'legacy-password-1' });
  assert.equal(login.user.id, String(U1));
  assert.equal(await prisma.refreshToken.count({ where: { userId: String(U1), tokenHash: 'a'.repeat(64) } }), 1);

  // 3. A second run refuses to merge into a non-empty database
  await assert.rejects(runImport(uri, { dryRun: false }), /already has users/);

  // The Mongo side is exactly as it was
  const mongoAfter = JSON.stringify(await Promise.all((await db.listCollections().toArray()).map(async (c2) => [c2.name, await db.collection(c2.name).countDocuments()])));
  assert.equal(mongoAfter, mongoBefore);
  await db.dropDatabase();
  await client.close();
});
