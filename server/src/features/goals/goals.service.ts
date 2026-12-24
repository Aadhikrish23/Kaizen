import { prisma } from '../../config/prisma';
import { toDocs } from '../../utils/doc';
import { computeGoalProgress, GoalSnapshot, normalizeDate } from './goals.logic';
import { todayInTz } from '../../utils/dates';
import { mustNotEatLess } from '../health/bodyRules';

/** Append a history entry (snapshot of the new goal state) when goal fields changed. */
export const recordGoalChange = async (userId: string, after: GoalSnapshot, changed: string[], startWeightKg?: number | null) => {
  if (changed.length === 0) return null;
  return prisma.goalHistory.create({
    data: {
    userId,
    goal: after.goal ?? null,
    targetWeightKg: after.targetWeightKg ?? null,
    targetDate: normalizeDate(after.targetDate),
    startWeightKg: startWeightKg ?? null,
    changed,
    },
  });
};

// These fields were stored as explicit nulls in the Mongo documents
const GOAL_HISTORY_NULLS = ['goal', 'targetWeightKg', 'targetDate', 'startWeightKg'];

export const getGoalHistory = async (userId: string, limit = 50) =>
  toDocs(await prisma.goalHistory.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit }), GOAL_HISTORY_NULLS);

export const getGoalProgress = async (user: any) => {
  const userId = String(user._id || user.id);
  const [weighIns, latest] = await Promise.all([
    prisma.weightLog.findMany({ where: { userId }, orderBy: { date: 'asc' } }),
    prisma.goalHistory.findFirst({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
  ]);
  const fresh = await prisma.user.findUnique({ where: { id: userId }, select: { targetWeightKg: true, targetDate: true, heightCm: true, currentWeightKg: true, dob: true } });
  return computeGoalProgress({
    startWeightKg: latest?.startWeightKg ?? null,
    goalSetDate: latest ? todayInTz(user.timezone, new Date((latest as any).createdAt)) : null,
    targetWeightKg: fresh?.targetWeightKg ?? user.targetWeightKg ?? null,
    targetDate: normalizeDate(fresh?.targetDate ?? user.targetDate),
    today: todayInTz(user.timezone),
    heightCm: fresh?.heightCm,
    mayLoseWeight: !mustNotEatLess(fresh ?? {}),
    weighIns: weighIns.map((w: any) => ({ date: w.date, weight: w.weight })),
  });
};
