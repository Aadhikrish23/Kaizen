import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';

/**
 * Run `work` while no other request can create or change this person's workout of that day. There is no unique (user, date) in the
 * table (older data may hold two), so two requests at the same moment would otherwise both create one.
 */
export const withWorkoutDayLock = <T>(userId: string, date: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`workout:${userId}:${date}`}, 0))`;
    return work(tx);
  });
