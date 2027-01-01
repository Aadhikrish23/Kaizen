import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';

export const getLogsByDate = async (date: string, userId: string) => {
  const logs = toDocs(await prisma.waterLog.findMany({ where: { date, userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }));
  const totalAmount = logs.reduce((sum, item) => sum + item.amount, 0);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { bottleSizeMl: true, bottleLeftMl: true } });
  const bottle = user?.bottleSizeMl ? { sizeMl: user.bottleSizeMl, leftMl: user.bottleLeftMl ?? user.bottleSizeMl } : null;
  return { date, totalAmount, logs, bottle };
};

export const saveBottle = async (userId: string, sizeMl: number, leftMl: number) => {
  await prisma.user.update({ where: { id: userId }, data: { bottleSizeMl: sizeMl, bottleLeftMl: leftMl } });
  return { sizeMl, leftMl };
};

export const createLog = async ({ bottleLeftMl, ...data }: { amount: number; time: string; date: string; userId: string; clientRequestId?: string; bottleLeftMl?: number }) => {
  const { doc, replayed } = await createIdempotent(
    data.clientRequestId,
    async () => toDoc(await prisma.waterLog.findFirst({ where: { userId: data.userId, clientRequestId: data.clientRequestId } })),
    async () => toDoc(await prisma.waterLog.create({ data }))
  );
  // A replayed request must not move the bottle back
  if (!replayed && bottleLeftMl !== undefined) await prisma.user.updateMany({ where: { id: data.userId, bottleSizeMl: { gte: bottleLeftMl } }, data: { bottleLeftMl } });
  if (!replayed) recordActivity(data.userId, 'water_goal', data.date, doc._id); // rewarded only once the daily goal is reached
  return doc;
};

export const deleteLog = async (id: string, userId: string) => {
  return deleteOwned(prisma.waterLog, { id, userId });
};
