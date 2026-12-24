import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { bodyNotice, safeCalorieTarget } from '../health/bodyRules';
import { summarizePerformed } from '../workouts/workout.volume';

export const getSummaryByDate = async (dateStr: string, userId: string) => {
  const [waterLogs, meals, weightLog, workoutLog, sleepLog, user] = await Promise.all([
        prisma.waterLog.findMany({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDocs(r)),
    prisma.mealLog.findMany({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDocs(r)),
    prisma.weightLog.findFirst({ where: { date: dateStr, userId } }),
    prisma.workoutLog.findFirst({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDoc(r)),
    prisma.sleepLog.findFirst({ where: { date: dateStr, userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { calorieDailyTarget: true, proteinDailyTargetG: true, waterDailyTargetMl: true, targetWeightKg: true, currentWeightKg: true, heightCm: true, gender: true, dob: true, activityLevel: true, goal: true } })
  ]);

  const totalWater = waterLogs.reduce((sum, item) => sum + item.amount, 0);
  const totalCalories = meals.reduce((sum, item) => sum + item.calories, 0);
  const totalProtein = meals.reduce((sum, item) => sum + (item.protein || 0), 0);
  const totalCarbs = meals.reduce((sum, item) => sum + (item.carbs || 0), 0);
  const totalFat = meals.reduce((sum, item) => sum + (item.fat || 0), 0);

  // Pull targets from user profile, with sensible defaults
  const calorieGoal = safeCalorieTarget(user ?? {});
  const proteinGoal = user?.proteinDailyTargetG ?? 150;
  const waterGoal = user?.waterDailyTargetMl ?? 2500;
  const targetWeight = user?.targetWeightKg ?? null; // null until the person sets one: never a made-up goal

  // Only what was really done counts: a set that is not ticked, or a plan that was only loaded, is not a finished exercise
  const exercises = (workoutLog?.exercises as any[] | undefined) ?? [];
  const done = summarizePerformed(exercises);

  return {
    date: dateStr,
    nutrition: {
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      calorieGoal,
      proteinGoal,
      meals
    },
    hydration: {
      totalWater,
      waterGoal,
      logs: waterLogs
    },
    bodyMetrics: {
      weight: weightLog ? weightLog.weight : null,
      targetWeight,
      notice: bodyNotice(user ?? {})
    },
    sleep: {
      logged: !!sleepLog,
      durationMinutes: sleepLog?.durationMinutes || 0,
      cyclesCount: sleepLog?.cyclesCount || 0,
      quality: sleepLog?.quality || 0,
      recoveryScore: sleepLog?.recoveryScore || 0,
      bedtime: sleepLog?.bedtime || null,
      wakeTime: sleepLog?.wakeTime || null,
      deepSleepMinutes: sleepLog?.deepSleepMinutes || 0,
      remSleepMinutes: sleepLog?.remSleepMinutes || 0
    },
    strength: {
      workoutCompleted: done.exercises > 0,
      splitName: workoutLog?.splitName || null,
      totalVolumeKg: workoutLog?.totalVolumeKg || 0,
      exercisesCount: done.exercises,
      plannedExercisesCount: exercises.length,
      completedSets: done.sets,
      totalReps: done.reps,
      totalSeconds: done.seconds,
      workout: workoutLog || null
    }
  };
};
