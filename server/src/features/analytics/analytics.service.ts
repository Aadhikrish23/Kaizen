import { todayInTz, addDaysTz, dateRange } from '../../utils/dates';
import { prisma } from '../../config/prisma';
import { isPerformedWorkout, averageOfLoggedDays } from '../reports/aggregate';
import { round1 } from '../../utils/numbers';
import { summarizePerformed } from '../workouts/workout.volume';
import { buildExerciseProgress } from './exerciseProgress';

export const getAnalyticsDashboard = async (userId: string, days: number = 30, timezone?: string) => {
  // Buckets are calendar days in the user's timezone (see docs/timezone.md).
  const endDateStr = todayInTz(timezone);
  const startDateStr = addDaysTz(endDateStr, -(days - 1)); // today included, the same window as the reports

  // Fetch all logs in the date range
  const [waterLogs, meals, weightLogs, workoutLogs] = await Promise.all([
        prisma.waterLog.findMany({ where: { userId, date: { gte: startDateStr, lte: endDateStr } } }),
    prisma.mealLog.findMany({ where: { userId, date: { gte: startDateStr, lte: endDateStr } } }),
    prisma.weightLog.findMany({ where: { userId, date: { gte: startDateStr, lte: endDateStr } }, orderBy: { date: 'asc' } }),
    prisma.workoutLog.findMany({ where: { userId, date: { gte: startDateStr, lte: endDateStr } }, orderBy: { date: 'asc' } })
  ]);

  // Aggregate by Date
  const dateMap: Record<string, any> = {};
  
  // Initialize map with all dates in range
  for (const dStr of dateRange(startDateStr, endDateStr)) {
    dateMap[dStr] = {
      date: dStr,
      waterAmount: 0,
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      weight: null,
      workoutVolume: 0,
      workoutSets: 0,
      workoutReps: 0,
      workoutSeconds: 0
    };
  }

  // Populate Water
  waterLogs.forEach(log => {
    if (dateMap[log.date]) dateMap[log.date].waterAmount += log.amount;
  });

  // Populate Meals
  meals.forEach(meal => {
    if (dateMap[meal.date]) {
      dateMap[meal.date].calories += meal.calories;
      dateMap[meal.date].protein += meal.protein || 0;
      dateMap[meal.date].carbs += meal.carbs || 0;
      dateMap[meal.date].fat += meal.fat || 0;
    }
  });

  // Populate Weight
  weightLogs.forEach(log => {
    if (dateMap[log.date]) dateMap[log.date].weight = log.weight;
  });

  // Populate Workout Volume
  workoutLogs.forEach(log => {
    const day = dateMap[log.date];
    if (!day) return;
    const done = summarizePerformed(log.exercises);
    day.workoutVolume += log.totalVolumeKg;
    day.workoutSets += done.sets;
    day.workoutReps += done.reps;
    day.workoutSeconds += done.seconds;
  });

  for (const day of Object.values(dateMap)) for (const key of ['calories', 'protein', 'carbs', 'fat', 'waterAmount', 'workoutVolume']) day[key] = round1(day[key]);
  const dailyStats = Object.values(dateMap).sort((a: any, b: any) => a.date.localeCompare(b.date));

  // Averages over the days on which that value was logged (a day without a log is "no data", never zero)
  const calories = averageOfLoggedDays(dailyStats.map((d) => d.calories));
  const protein = averageOfLoggedDays(dailyStats.map((d) => d.protein));

  return {
    timeRange: `${days} days`,
    avgCalories: calories.average ?? 0,
    calorieDays: calories.days,
    avgProtein: protein.average ?? 0,
    proteinDays: protein.days,
    totalWorkouts: workoutLogs.filter((w) => isPerformedWorkout(w as any)).length, // a plan that was only loaded is not a workout
    exerciseProgress: buildExerciseProgress(workoutLogs),
    dailyStats
  };
};
