import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';

export const getLogsByDate = async (date: string, userId: string) => {
  const logs = toDocs(await prisma.waterLog.findMany({ where: { date, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
  const totalAmount = logs.reduce((sum, item) => sum + item.amount, 0);
  return { date, totalAmount, logs };
};

export const createLog = async (data: { amount: number; time: string; date: string; userId: string; clientRequestId?: string }) => {
  const { doc, replayed } = await createIdempotent(
    data.clientRequestId,
    async () => toDoc(await prisma.waterLog.findFirst({ where: { userId: data.userId, clientRequestId: data.clientRequestId } })),
    async () => toDoc(await prisma.waterLog.create({ data }))
  );
  if (!replayed) recordActivity(data.userId, 'water_goal', data.date, doc._id); // rewarded only once the daily goal is reached
  return doc;
};

export const deleteLog = async (id: string, userId: string) => {
  return deleteOwned(prisma.waterLog, { id, userId });
};
