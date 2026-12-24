import { z } from 'zod';

/**
 * The plausible range of every value a person can save, in one place. The ranges are wide on purpose: they stop typing mistakes and
 * impossible numbers (which would spoil targets, charts and totals), they do not judge anybody.
 */
export const LIMITS = {
  heightCm: { min: 90, max: 250 },
  weightKg: { min: 20, max: 500 },
  targetWeightKg: { min: 25, max: 500 },
  ageYears: { min: 13, max: 120 },
  calorieTarget: { min: 1200, max: 10000 },
  proteinTargetG: { min: 10, max: 500 },
  waterTargetMl: { min: 500, max: 10000 },
  mealCalories: { min: 0, max: 10000 },
  macroG: { min: 0, max: 1000 },
  waterMl: { min: 1, max: 5000 },
  liftKg: { min: 0, max: 1000 },
  reps: { min: 0, max: 1000 }, // seconds for timed exercises are stored here too, see `seconds`
  workoutMinutes: { min: 0, max: 1440 },
  setsPerExercise: 50,
  exercisesPerWorkout: 50,
} as const;

/** A number between two limits, with a message that names the field. */
export const amount = (label: string, { min, max }: { min: number; max: number }, unit = '') => {
  const text = `${label} must be between ${min} and ${max}${unit ? ` ${unit}` : ''}`;
  return z.number({ error: `${label} must be a number` }).min(min, text).max(max, text);
};

/** Text with a maximum length and a message that names the field. */
export const text = (label: string, max: number) =>
  z.string({ error: `${label} is required` }).min(1, `${label} is required`).max(max, `${label} can have at most ${max} characters`);
export const note = (label: string, max = 2000) => z.string().max(max, `${label} can have at most ${max} characters`);

export const isRealDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

/** The day a log belongs to: a real calendar date. */
export const calendarDate = (label = 'Date') =>
  z.string({ error: `${label} is required` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} must be in YYYY-MM-DD format`).refine(isRealDate, `${label} must be a real calendar date`);

/** 24-hour clock time, 00:00 to 23:59. */
export const clockTime = (label = 'Time') =>
  z.string({ error: `${label} is required` }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label} must be a time from 00:00 to 23:59`);

/** Meal times are stored as shown ("08:30 AM" or "20:30"). Other spellings come from the browser's language and are only kept short. */
export const isPlausibleMealTime = (s: string): boolean => {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?$/.exec(s.trim());
  if (!m) return !/^[\d:.\s-]*$/.test(s);
  const hour = Number(m[1]);
  return Number(m[2]) < 60 && (m[3] ? hour >= 1 && hour <= 12 : hour <= 23);
};
export const mealTime = () => text('Time', 20).refine(isPlausibleMealTime, 'Time must be a real time of day');
