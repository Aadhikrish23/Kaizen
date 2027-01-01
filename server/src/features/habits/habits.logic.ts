// Pure habit rules: no I/O. A week runs Monday to Sunday.
import { addDaysTz, weekdayOfDate } from '../../utils/dates';

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/**
 * Where a habit stands on `date`, given every day it was done. It is due when the week still needs it and either
 * enough days have passed to spread it evenly, or there are only just enough days left.
 */
export const habitStatus = (perWeek: number, doneDates: string[], date: string) => {
  const dayIndex = (weekdayOfDate(date) + 6) % 7; // Monday = 0
  const monday = addDaysTz(date, -dayIndex);
  const done = new Set(doneDates);
  const week = Array.from({ length: 7 }, (_, i) => done.has(addDaysTz(monday, i)));
  const count = week.filter(Boolean).length;
  const doneToday = done.has(date);
  const last = doneDates.filter((d) => d < date).sort().pop();
  const spaced = !last || daysBetween(last, date) >= Math.floor(7 / perWeek);
  const needed = perWeek - count;
  const due = !doneToday && needed > 0 && (spaced || needed >= 7 - dayIndex);
  return { week, count, done: doneToday, due };
};
