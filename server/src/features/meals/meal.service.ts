import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned, updateOwned } from '../../utils/ownedOps';
import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Calories and macros of a day, rounded to 0.1 so that adding decimals never shows as 23.200000000000003. */
export const dayTotals = (meals: Array<{ calories: number; protein?: number | null; carbs?: number | null; fat?: number | null }>) => {
  const sum = (k: 'calories' | 'protein' | 'carbs' | 'fat') => round1(meals.reduce((total, m) => total + (m[k] || 0), 0));
  return { totalCalories: sum('calories'), totalProtein: sum('protein'), totalCarbs: sum('carbs'), totalFat: sum('fat') };
};

export const getLogsByDate = async (date: string, userId: string) => {
  const meals = toDocs(await prisma.mealLog.findMany({ where: { date, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
  return { date, ...dayTotals(meals), meals };
};

export const createLog = async (data: { 
  name: string; 
  calories: number; 
  protein?: number; 
  carbs?: number; 
  fat?: number; 
  mealType: string; 
  time: string; 
  date: string; 
  userId: string; 
  clientRequestId?: string;
}) => {
  // A replayed request (same clientRequestId) returns the original document: no duplicate meal, no second XP award
  const { doc, replayed } = await createIdempotent(
    data.clientRequestId,
    async () => toDoc(await prisma.mealLog.findFirst({ where: { userId: data.userId, clientRequestId: data.clientRequestId } })),
    async () => toDoc(await prisma.mealLog.create({ data }))
  );
  if (!replayed) recordActivity(data.userId, 'meal', data.date, doc._id);
  return doc;
};

export const deleteLog = async (id: string, userId: string) => {
  return deleteOwned(prisma.mealLog, { id, userId });
};

export const updateLog = async (id: string, userId: string, data: Record<string, unknown>) => {
  return updateOwned(prisma.mealLog, { id, userId }, data);
};
