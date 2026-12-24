// Calendar dates on the client are the browser's local dates; the server buckets by the user's
// stored IANA timezone, which we keep equal to the browser's (see docs/timezone.md).

export const localDateString = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const browserTimezone = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How every date is written in the app: "25 Dec 2026" for YYYY-MM-DD. A moment with a time is shown as the local day it falls on. */
export const showDate = (s: string): string => {
  const [y, m, d] = (s.length > 10 ? localDateString(new Date(s)) : s).split('-').map(Number);
  return MONTHS[m - 1] && d ? `${d} ${MONTHS[m - 1]} ${y}` : s;
};

/** The same without the year, for charts: "25 Dec". */
export const showDay = (s: string): string => showDate(s).replace(/ \d{4}$/, '');

/** Parse YYYY-MM-DD as a local calendar date (new Date('YYYY-MM-DD') is UTC midnight). */
export const parseLocalDate = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
