/**
 * The current time as the 24-hour "HH:MM" the API expects. `toLocaleTimeString` follows the browser's locale
 * ("10:46 AM" in en-US and en-IN), which the API rejects, so never send it.
 */
export const clockTime24 = (date: Date = new Date()): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
