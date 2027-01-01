import { prisma } from '../../config/prisma';
import { isPerformedWorkout } from '../reports/aggregate';
import { isValidTimezone } from '../../utils/dates';
import {
  ReminderPrefs as Prefs, DEFAULT_PREFS, REMINDER_TYPES, computeDueReminders, localNow, parseClockToMinutes, TodayStatus,
  DueReminder, LocalNow, inQuietHours, toMinutes,
} from './reminders.logic';
import { listHabits } from '../habits/habits.service';

/** A habit that is due today is shown from its time until it is done or dismissed. */
const dueHabits = async (userId: string, prefs: Prefs, now: LocalNow): Promise<DueReminder[]> => {
  if (inQuietHours(prefs.quietHours, now.minutes)) return [];
  return (await listHabits(userId, now.date))
    .filter((h) => h.due && h.remindAt && now.minutes >= toMinutes(h.remindAt))
    .map((h) => ({ id: `habit:${h._id}`, type: 'habit' as const, time: h.remindAt!, date: now.date, message: `Today: ${h.name}.` }));
};

const clone = (p: Prefs): Prefs => JSON.parse(JSON.stringify(p));

export const getPrefs = async (userId: string): Promise<Prefs> => {
  const doc = await prisma.reminderPrefs.findUnique({ where: { userId } });
  if (!doc) return clone(DEFAULT_PREFS);
  // Fill in any type the user has not configured, so the client always sees all five
  const saved = doc.reminders as any[];
  const reminders = REMINDER_TYPES.map((type) => {
    const found = saved.find((r) => r.type === type);
    return found ? { type, enabled: found.enabled, times: [...found.times], days: [...(found.days || [])] } : clone(DEFAULT_PREFS).reminders.find((r) => r.type === type)!;
  });
  return { reminders, quietHours: { ...DEFAULT_PREFS.quietHours, ...(doc.quietHours as any) } };
};

export const savePrefs = async (userId: string, input: { reminders: any[]; quietHours?: any }): Promise<Prefs> => {
  const current = await getPrefs(userId);
  const reminders = REMINDER_TYPES.map((type) => {
    const given = input.reminders.find((r) => r.type === type);
    return given
      ? { type, enabled: given.enabled, times: [...given.times].sort(), days: [...new Set<number>(given.days || [])].sort() }
      : current.reminders.find((r) => r.type === type)!;
  });
  const quietHours = input.quietHours ?? current.quietHours;
  await prisma.reminderPrefs.upsert({ where: { userId }, create: { userId, reminders: reminders as any, quietHours: quietHours as any }, update: { reminders: reminders as any, quietHours: quietHours as any } });
  return { reminders, quietHours };
};

export const getDue = async (user: any, instant: Date = new Date()) => {
  const userId = String(user._id || user.id);
  const tz = isValidTimezone(user.timezone) ? user.timezone : 'UTC';
  const now = localNow(instant, tz);
  const prefs = await getPrefs(userId);
  const habits = await dueHabits(userId, prefs, now);
  // Nothing enabled: skip the status queries entirely
  if (!prefs.reminders.some((r) => r.enabled && r.times.length > 0)) return habits;

  const date = now.date;
  const [water, meals, weight, sleep, workouts] = await Promise.all([
    prisma.waterLog.findMany({ where: { userId, date } }),
    prisma.mealLog.findMany({ where: { userId, date } }),
    prisma.weightLog.findFirst({ where: { userId, date } }),
    prisma.sleepLog.findFirst({ where: { userId, date } }),
    prisma.workoutLog.findMany({ where: { userId, date } }),
  ]);
  const status: TodayStatus = {
    waterTotalMl: water.reduce((s: number, l: any) => s + (l.amount || 0), 0),
    waterGoalMl: user.waterDailyTargetMl || 2500,
    weightLoggedToday: !!weight,
    workoutPerformedToday: workouts.some((w: any) => isPerformedWorkout(w)),
    sleepLoggedToday: !!sleep,
    mealMinutesToday: meals.map((m: any) => parseClockToMinutes(m.time)).filter((m: number | null): m is number => m !== null),
  };
  return [...computeDueReminders(prefs, now, status), ...habits];
};
