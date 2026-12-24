/**
 * The current time as the 24-hour "HH:MM" the API expects. `toLocaleTimeString` follows the browser's locale
 * ("10:46 AM" in en-US and en-IN), which the API rejects, so never send it.
 */
export const clockTime24 = (date: Date = new Date()): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/** The meal people usually have at this hour, as a first choice in the form. */
export const mealTypeAt = (date: Date = new Date()): 'breakfast' | 'lunch' | 'dinner' | 'snack' => {
  const h = date.getHours();
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  return h >= 18 && h < 23 ? 'dinner' : 'snack';
};
