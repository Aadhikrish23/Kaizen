import { prisma } from '../config/prisma';
import { DEFAULT_TIMEZONE, isValidTimezone, todayInTz } from './dates';

export const getUserTimezone = async (userId: unknown): Promise<string> => {
  const user = await prisma.user.findUnique({ where: { id: String(userId) }, select: { timezone: true } });
  return isValidTimezone(user?.timezone) ? user.timezone : DEFAULT_TIMEZONE;
};

/** Today's calendar date in the user's timezone. */
export const todayForUser = async (userId: unknown): Promise<string> => todayInTz(await getUserTimezone(userId));
