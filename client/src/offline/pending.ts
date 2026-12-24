// Pure helpers (no imports) so server/test can exercise them. Entries added offline count at once on the day they belong to; they are
// marked until they have been sent.

interface Waiting { clientRequestId: string; userId: string; kind: string; status: string; body: Record<string, unknown> }
interface Meal { _id: string; name: string; calories: number; protein?: number; carbs?: number; fat?: number; clientRequestId?: string; waiting?: boolean }
interface Day { totalCalories: number; totalProtein: number; totalCarbs: number; totalFat: number; meals: Meal[] }

/** This person's entries of one kind and day that still wait to be sent. */
export const waitingFor = <I extends Waiting>(items: I[], userId: string | undefined, kind: string, date: string): I[] =>
  items.filter((i) => i.kind === kind && i.status === 'pending' && i.userId === userId && i.body.date === date);

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The day's meals and totals with the waiting meals added. A meal the server already has (its answer got lost) is not added twice. */
export const withWaitingMeals = <D extends Day>(day: D, waiting: Waiting[]): D => {
  const known = new Set(day.meals.map((m) => m.clientRequestId).filter(Boolean));
  const extra = waiting
    .filter((i) => !known.has(i.clientRequestId))
    .map((i) => ({ ...i.body, _id: i.clientRequestId, waiting: true }) as unknown as Meal);
  if (extra.length === 0) return day;
  const sum = (start: number, field: 'calories' | 'protein' | 'carbs' | 'fat') => round1(extra.reduce((t, m) => t + (Number(m[field]) || 0), start));
  return {
    ...day,
    totalCalories: sum(day.totalCalories, 'calories'),
    totalProtein: sum(day.totalProtein, 'protein'),
    totalCarbs: sum(day.totalCarbs, 'carbs'),
    totalFat: sum(day.totalFat, 'fat'),
    meals: [...day.meals, ...extra],
  };
};
