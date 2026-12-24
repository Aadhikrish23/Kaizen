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

export const upsertLog = async (data: { weight: number; date: string; notes?: string; userId: string; clientRequestId?: string }) => {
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
  if (!replayed) recordActivity(data.userId, 'weight', data.date, log?._id); // deduped per day, so edits earn nothing extra
  return log;
};

export const deleteLog = async (id: string, userId: string) => {
  return deleteOwned(prisma.weightLog, { id, userId });
};
