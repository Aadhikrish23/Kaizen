import { AppError } from '../../middleware/errorHandler';
import { findBodyProblem } from '../health/bodyRules';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';

export const getHistory = async (userId: string) => {
  return toDocs(await prisma.weightLog.findMany({ where: { userId }, orderBy: { date: 'asc' } }));
};

export const getDailyLog = async (date: string, userId: string) => {
  return toDoc(await prisma.weightLog.findFirst({ where: { date, userId } }));
};

/** The newest weigh-in is the current weight, so targets and safety checks follow it. An older day never changes the profile. */
const syncProfileWeight = async (userId: string, changedDate: string) => {
  const newest = await prisma.weightLog.findFirst({ where: { userId }, orderBy: { date: 'desc' }, select: { date: true, weight: true } });
  if (newest && changedDate >= newest.date) {
    await prisma.user.updateMany({ where: { id: userId }, data: { currentWeightKg: newest.weight } });
  }
};

export const upsertLog = async (data: { weight: number; date: string; notes?: string; userId: string; clientRequestId?: string }) => {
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
  if (!replayed) await syncProfileWeight(data.userId, data.date);
  if (!replayed) recordActivity(data.userId, 'weight', data.date, log?._id); // deduped per day, so edits earn nothing extra
  return log;
};

export const deleteLog = async (id: string, userId: string) => {
  const deleted: any = await deleteOwned(prisma.weightLog, { id, userId });
  if (deleted?.date) await syncProfileWeight(userId, deleted.date);
  return deleted;
};
