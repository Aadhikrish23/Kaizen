// Pure helpers of the sleep screen (no imports) so server/test can exercise them.

/** Minutes from a bedtime to a wake-up time (HH:MM), across midnight where needed. */
export const minutesAsleep = (bedtime: string, wakeTime: string): number => {
  const parse = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const [b, w] = [parse(bedtime), parse(wakeTime)];
  return w >= b ? w - b : 24 * 60 - b + w;
};

/** The day `days` before a calendar date (YYYY-MM-DD). */
export const daysBefore = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);

export interface Night { date: string; durationMinutes: number }

/** The seven days ending on `end`, oldest first. A day without a logged night has no hours: it stays a gap in the chart. */
export const lastSevenDays = (end: string, nights: Night[]): Array<{ date: string; hours: number | null }> =>
  [6, 5, 4, 3, 2, 1, 0].map((n) => {
    const date = daysBefore(end, n);
    const night = nights.find((x) => x.date === date);
    return { date, hours: night ? Math.round(night.durationMinutes / 6) / 10 : null };
  });
