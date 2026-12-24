import { createIdempotent } from '../../utils/idempotency';
import { recordActivity } from '../gamification/gamification.service';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';

/** The sleep log document as the API returns it (row plus `_id`). */
export type ISleepLog = any;

/**
 * Calculates duration in minutes from HH:MM bedtime to HH:MM wakeTime,
 * properly accounting for crossing midnight.
 */
export const calculateDurationFromTimes = (bedtime: string, wakeTime: string): number => {
  const parseMinutes = (timeStr: string): number => {
    const parts = timeStr.trim().split(':');
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    return hours * 60 + minutes;
  };

  const bedMin = parseMinutes(bedtime);
  const wakeMin = parseMinutes(wakeTime);

  if (wakeMin >= bedMin) {
    return wakeMin - bedMin;
  } else {
    // Overnight sleep (e.g. 23:00 to 07:00)
    return (24 * 60 - bedMin) + wakeMin;
  }
};

/**
 * Calculates recovery score (0 - 100) based on sleep duration and subjective quality (1-5).
 * A night that was not rated (quality 0) is judged by its duration alone.
 */
export const calculateRecoveryScore = (durationMinutes: number, quality: number): number => {
  // Duration score (max 60 points) - 7 to 9 hours is optimal (420 to 540 min)
  let durationScore = 0;
  if (durationMinutes >= 420 && durationMinutes <= 540) {
    durationScore = 60;
  } else if (durationMinutes < 420) {
    durationScore = Math.max(10, Math.round(60 * (durationMinutes / 420)));
  } else {
    // Oversleeping slight penalty
    durationScore = Math.max(35, 60 - Math.round((durationMinutes - 540) / 10));
  }

  // Quality score (max 40 points)
  if (!(quality > 0)) return Math.min(100, Math.round((durationScore / 60) * 100));
  const safeQuality = Math.min(Math.max(quality, 1), 5);
  const qualityScore = Math.round((Math.min(safeQuality, 4) / 4) * 40); // good (4) and great (5) nights get all points, so rating one never costs any

  return Math.min(100, Math.max(0, durationScore + qualityScore));
};

/**
 * Computes optimal bedtime recommendation windows given a target morning wake time
 * based on 90-minute sleep cycles + 15 min sleep latency.
 */
export const calculateOptimalSleepWindows = (targetWakeTime: string) => {
  const parts = targetWakeTime.trim().split(':');
  const wakeHours = parseInt(parts[0], 10) || 7;
  const wakeMinutes = parseInt(parts[1], 10) || 0;
  const wakeTotal = wakeHours * 60 + wakeMinutes;

  const latencyMinutes = 15;
  const cycles = [
    { cycles: 6, durationHours: '9h', label: 'Longer Night', desc: 'About 6 cycles (~9h). Often chosen after hard training or when you are short on sleep' },
    { cycles: 5, durationHours: '7h 30m', label: 'Typical Target', desc: 'About 5 cycles (~7.5h). A commonly suggested target for most adults' },
    { cycles: 4, durationHours: '6h', label: 'Shorter Night', desc: 'About 4 cycles (~6h). Many people feel they need more than this regularly' },
    { cycles: 3, durationHours: '4h 30m', label: 'Very Short Night', desc: 'About 3 cycles (~4.5h). Best kept for occasional nights' }
  ];

  return cycles.map(c => {
    const totalSleepMin = c.cycles * 90 + latencyMinutes;
    let bedTotal = wakeTotal - totalSleepMin;
    while (bedTotal < 0) {
      bedTotal += 24 * 60;
    }
    const h = Math.floor(bedTotal / 60);
    const m = bedTotal % 60;
    const formatted = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return {
      ...c,
      bedtime: formatted
    };
  });
};

export interface UpsertSleepData {
  date: string;
  bedtime: string;
  wakeTime: string;
  durationMinutes?: number;
  quality?: number;
  deepSleepMinutes?: number;
  remSleepMinutes?: number;
  lightSleepMinutes?: number;
  awakeMinutes?: number;
  notes?: string;
  userId: string;
  clientRequestId?: string;
}

export const upsertSleepLog = async (data: UpsertSleepData): Promise<ISleepLog> => {
  const duration = data.durationMinutes !== undefined && data.durationMinutes > 0
    ? data.durationMinutes
    : calculateDurationFromTimes(data.bedtime, data.wakeTime);

  const cyclesCount = Number((duration / 90).toFixed(1));
  // Not rated stays "not rated" (0); correcting the times of a rated night keeps its rating
  const quality = data.quality ?? (await prisma.sleepLog.findFirst({ where: { userId: data.userId, date: data.date }, select: { quality: true } }))?.quality ?? 0;
  const recoveryScore = calculateRecoveryScore(duration, quality);

  // Auto-estimate stages if not provided
  const deepSleepMinutes = data.deepSleepMinutes !== undefined
    ? data.deepSleepMinutes
    : Math.round(duration * 0.20);

  const remSleepMinutes = data.remSleepMinutes !== undefined
    ? data.remSleepMinutes
    : Math.round(duration * 0.25);

  const awakeMinutes = data.awakeMinutes !== undefined
    ? data.awakeMinutes
    : Math.max(0, Math.round(duration * 0.05));

  const lightSleepMinutes = data.lightSleepMinutes !== undefined
    ? data.lightSleepMinutes
    : Math.max(0, duration - deepSleepMinutes - remSleepMinutes - awakeMinutes);

  const updateDoc = {
    bedtime: data.bedtime,
    wakeTime: data.wakeTime,
    durationMinutes: duration,
    quality,
    cyclesCount,
    deepSleepMinutes,
    remSleepMinutes,
    lightSleepMinutes,
    awakeMinutes,
    recoveryScore,
    notes: data.notes || '',
    ...(data.clientRequestId ? { clientRequestId: data.clientRequestId } : {})
  };

  // A replay of the same request returns the stored log instead of re-applying it (and awards nothing twice)
  const { doc: log, replayed } = await createIdempotent<ISleepLog>(
    data.clientRequestId,
    async () => toDoc(await prisma.sleepLog.findFirst({ where: { userId: data.userId, clientRequestId: data.clientRequestId } })),
    async () => toDoc(await prisma.sleepLog.upsert({ where: { userId_date: { userId: data.userId, date: data.date } }, create: { userId: data.userId, date: data.date, ...updateDoc }, update: updateDoc }))
  );

  if (!replayed) recordActivity(data.userId, 'sleep', data.date, log?._id); // deduped per day
  return log;
};

export const getSleepLogByDate = async (userId: string, date: string): Promise<ISleepLog | null> => {
  return toDoc(await prisma.sleepLog.findFirst({ where: { userId, date } }));
};

export const getSleepLogs = async (
  userId: string,
  startDate?: string,
  endDate?: string
): Promise<ISleepLog[]> => {
    const where: Record<string, any> = { userId };
  if (startDate && endDate) {
    where.date = { gte: startDate, lte: endDate };
  } else if (startDate) {
    where.date = { gte: startDate };
  } else if (endDate) {
    where.date = { lte: endDate };
  }
  return toDocs(await prisma.sleepLog.findMany({ where, orderBy: { date: 'desc' }, take: 30 }));
};

export const deleteSleepLog = async (userId: string, id: string): Promise<ISleepLog | null> => {
  return deleteOwned(prisma.sleepLog, { id, userId });
};
