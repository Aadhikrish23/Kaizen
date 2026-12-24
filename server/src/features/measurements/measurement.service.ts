
import { pickAllowed } from '../../utils/pickAllowed';
import { MEASUREMENT_FIELDS } from './measurement.schema';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';

/** The measurement document as the API returns it (row plus `_id`). */
export type IMeasurementLog = any;

export const getMeasurementsByUser = async (userId: string): Promise<IMeasurementLog[]> => {
  return toDocs(await prisma.measurementLog.findMany({ where: { userId }, orderBy: { date: 'desc' } }));
};

export const getMeasurementsByDateRange = async (
  userId: string,
  startDate: string,
  endDate: string
): Promise<IMeasurementLog[]> => {
    return toDocs(await prisma.measurementLog.findMany({ where: { userId, date: { gte: startDate, lte: endDate } }, orderBy: { date: 'asc' } }));
};

export const upsertMeasurement = async (
  userId: string,
  date: string,
  data: Partial<IMeasurementLog>
): Promise<IMeasurementLog> => {
    const fields = pickAllowed(data, MEASUREMENT_FIELDS) as Record<string, any>; // never userId/date/_id from the client
  return toDoc(await prisma.measurementLog.upsert({ where: { userId_date: { userId, date } }, create: { userId, date, ...fields }, update: fields }));
};

export const deleteMeasurement = (id: string, userId: string): Promise<IMeasurementLog | null> => deleteOwned(prisma.measurementLog, { id, userId });
