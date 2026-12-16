import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';

export const getSummaryByDate = async (dateStr: string, userId: string) => {
  const [waterLogs, meals, weightLog, workoutLog, sleepLog, user] = await Promise.all([
        prisma.waterLog.findMany({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDocs(r)),
    prisma.mealLog.findMany({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDocs(r)),
    prisma.weightLog.findFirst({ where: { date: dateStr, userId } }),
    prisma.workoutLog.findFirst({ where: { date: dateStr, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }).then((r) => toDoc(r)),
    prisma.sleepLog.findFirst({ where: { date: dateStr, userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { calorieDailyTarget: true, proteinDailyTargetG: true, waterDailyTargetMl: true, targetWeightKg: true, currentWeightKg: true } })
  ]);

  const totalWater = waterLogs.reduce((sum, item) => sum + item.amount, 0);
  const totalCalories = meals.reduce((sum, item) => sum + item.calories, 0);
  const totalProtein = meals.reduce((sum, item) => sum + (item.protein || 0), 0);
  const totalCarbs = meals.reduce((sum, item) => sum + (item.carbs || 0), 0);
  const totalFat = meals.reduce((sum, item) => sum + (item.fat || 0), 0);

  // Pull targets from user profile, with sensible defaults
  const calorieGoal = user?.calorieDailyTarget ?? 2000;
  const proteinGoal = user?.proteinDailyTargetG ?? 150;
  const waterGoal = user?.waterDailyTargetMl ?? 2500;
  const targetWeight = user?.targetWeightKg ?? user?.currentWeightKg ?? 70;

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
      targetWeight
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
      workoutCompleted: !!workoutLog,
      splitName: workoutLog?.splitName || null,
      totalVolumeKg: workoutLog?.totalVolumeKg || 0,
      exercisesCount: (workoutLog?.exercises as any[] | undefined)?.length || 0,
      workout: workoutLog || null
    }
  };
};
