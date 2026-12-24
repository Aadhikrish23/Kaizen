import { AppError } from '../../middleware/errorHandler';
import { findBodyProblem } from '../health/bodyRules';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';

/** The newest date it is anywhere (UTC+14): someone travelling east of their stored time zone can still save today's weight. */
const latestToday = (): string => new Date(Date.now() + 14 * 3600000).toISOString().slice(0, 10);

export const getHistory = async (userId: string) => {
  return toDocs(await prisma.weightLog.findMany({ where: { userId }, orderBy: { date: 'asc' } }));
};

export const getDailyLog = async (date: string, userId: string) => {
  return toDoc(await prisma.weightLog.findFirst({ where: { date, userId } }));
};

/** The newest weigh-in up to today is the current weight, so targets and safety checks follow it. An older day never changes the profile. */
const syncProfileWeight = async (userId: string, changedDate: string, today: string) => {
  const newest = await prisma.weightLog.findFirst({ where: { userId, date: { lte: today } }, orderBy: { date: 'desc' }, select: { date: true, weight: true } });
  if (newest && changedDate >= newest.date) {
    await prisma.user.updateMany({ where: { id: userId }, data: { currentWeightKg: newest.weight } });
  }
};

export const upsertLog = async (data: { weight: number; date: string; notes?: string; userId: string; clientRequestId?: string }) => {
  const today = latestToday();
  if (data.date > today) {
    const message = 'A weigh-in cannot be in the future. Please check the date.';
    throw new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'date', message }]);
  }
  const user = await prisma.user.findUnique({ where: { id: data.userId }, select: { heightCm: true, currentWeightKg: true } });
  const problem = findBodyProblem({ heightCm: user?.heightCm, currentWeightKg: data.weight }, { currentWeightKg: data.weight });
  if (problem) throw new AppError(400, 'VALIDATION_ERROR', problem.message, [{ ...problem, path: 'weight' }]);

  // A replay of the same request returns the stored log and does not re-apply (it could overwrite a newer edit)
  const { doc: log, replayed } = await createIdempotent(
    data.clientRequestId,
    async () => toDoc(await prisma.weightLog.findFirst({ where: { userId: data.userId, clientRequestId: data.clientRequestId } })),
        async () =>
      toDoc(
        await prisma.weightLog.upsert({
          where: { userId_date: { userId: data.userId, date: data.date } },
          create: { userId: data.userId, date: data.date, weight: data.weight, notes: data.notes || '', ...(data.clientRequestId ? { clientRequestId: data.clientRequestId } : {}) },
          update: { weight: data.weight, notes: data.notes || '', ...(data.clientRequestId ? { clientRequestId: data.clientRequestId } : {}) },
        })
      )

  );
  if (!replayed) await syncProfileWeight(data.userId, data.date, today);
  if (!replayed) recordActivity(data.userId, 'weight', data.date, log?._id); // deduped per day, so edits earn nothing extra
  return log;
};

export const deleteLog = async (id: string, userId: string) => {
  const deleted: any = await deleteOwned(prisma.weightLog, { id, userId });
  if (!deleted) return deleted;
  const today = latestToday();
  if ((await prisma.weightLog.count({ where: { userId, date: { lte: today } } })) > 0) {
    await syncProfileWeight(userId, deleted.date, today);
  } else {
    // It was the only weigh-in: back to the weight known before it (from the profile, when the goal was set), or to none. A weight that
    // was typed into the profile afterwards is not touched.
    const before = await prisma.goalHistory.findFirst({
      where: { userId, startWeightKg: { not: null }, createdAt: { lt: deleted.createdAt } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { startWeightKg: true },
    });
    await prisma.user.updateMany({ where: { id: userId, currentWeightKg: deleted.weight }, data: { currentWeightKg: before?.startWeightKg ?? null } });
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { currentWeightKg: true } });
  return { ...deleted, currentWeightKg: user?.currentWeightKg ?? null };
};
