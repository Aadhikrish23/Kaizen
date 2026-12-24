import { prisma } from '../../config/prisma';
import { toDocs } from '../../utils/doc';
import { safeCalorieTarget } from '../health/bodyRules';
import { addDaysTz } from '../../utils/dates';
import { aggregateWeek, WeeklyAggregate } from './aggregate';

/** Load the user's logs for the `days` ending on `endDate` and aggregate them (the basis of every report). */
export const loadAggregate = async (user: any, endDate: string, days = 7): Promise<WeeklyAggregate> => {
  const userId = String(user._id || user.id);
  const startDate = addDaysTz(endDate, -(days - 1));
  const range = { gte: startDate, lte: endDate };

  const [meals, water, workouts, weights, sleep] = await Promise.all([
        prisma.mealLog.findMany({ where: { userId, date: range } }).then((r) => toDocs(r)),
    prisma.waterLog.findMany({ where: { userId, date: range } }).then((r) => toDocs(r)),
    prisma.workoutLog.findMany({ where: { userId, date: range } }).then((r) => toDocs(r)),
    prisma.weightLog.findMany({ where: { userId, date: range }, orderBy: { date: 'asc' } }).then((r) => toDocs(r)),
    prisma.sleepLog.findMany({ where: { userId, date: range } }).then((r) => toDocs(r)),
  ]);

  return aggregateWeek({
    endDate,
    days,
    targets: {
      calories: safeCalorieTarget(user),
      protein: user.proteinDailyTargetG || 150,
      water: user.waterDailyTargetMl || 2500,
    },
    meals: meals as any,
    water: water as any,
    workouts: workouts as any,
    weights: weights as any,
    sleep: sleep as any,
  });
};
