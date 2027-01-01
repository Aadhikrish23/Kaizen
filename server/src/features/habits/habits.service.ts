import { prisma, isUniqueViolation } from '../../config/prisma';
import { toDoc } from '../../utils/doc';
import { deleteOwned, updateOwned } from '../../utils/ownedOps';
import { addDaysTz } from '../../utils/dates';
import { AppError } from '../../middleware/errorHandler';
import { habitStatus } from './habits.logic';

const MAX_HABITS = 30;
type HabitInput = { name: string; perWeek: number; remindAt?: string | null };
const fields = (h: HabitInput) => ({ name: h.name.trim(), perWeek: h.perWeek, remindAt: h.remindAt ?? null });

export const listHabits = async (userId: string, date: string) => {
  const [habits, logs] = await Promise.all([
    prisma.habit.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    // Two weeks back is enough for this week's marks and the spacing since the last time
    prisma.habitLog.findMany({ where: { userId, date: { gte: addDaysTz(date, -14), lte: addDaysTz(date, 6) } } }),
  ]);
  return habits.map((h) => ({
    _id: h.id,
    name: h.name,
    perWeek: h.perWeek,
    remindAt: h.remindAt,
    ...habitStatus(h.perWeek, logs.filter((l) => l.habitId === h.id).map((l) => l.date), date),
  }));
};

export const createHabit = async (userId: string, input: HabitInput) => {
  if ((await prisma.habit.count({ where: { userId } })) >= MAX_HABITS) {
    throw new AppError(400, 'TOO_MANY_HABITS', `You can keep up to ${MAX_HABITS} habits. Remove one first.`);
  }
  return toDoc(await prisma.habit.create({ data: { userId, ...fields(input) } }), ['remindAt']);
};

export const updateHabit = (userId: string, id: string, input: HabitInput) =>
  updateOwned(prisma.habit, { id, userId }, fields(input), ['remindAt']);

export const deleteHabit = (userId: string, id: string) => deleteOwned(prisma.habit, { id, userId }, ['remindAt']);

/** Marks or unmarks one day; repeating the same call changes nothing. */
export const setDone = async (userId: string, habitId: string, date: string, done: boolean) => {
  if (!(await prisma.habit.findFirst({ where: { id: habitId, userId } }))) return false;
  if (!done) await prisma.habitLog.deleteMany({ where: { habitId, date } });
  else {
    try {
      await prisma.habitLog.create({ data: { userId, habitId, date } });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return true;
};
