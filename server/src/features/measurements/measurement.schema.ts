import { z } from 'zod';
import { LIMITS, amount, calendarDate } from '../../utils/limits';

export const measurementLogSchema = z.object({
  body: z.object({
    date: calendarDate(),
    weight: amount('Weight', LIMITS.weightKg, 'kg').optional(),
    bodyFatPercentage: amount('Body fat', { min: 1, max: 80 }, '%').optional(),
    chestCm: amount('Chest', { min: 30, max: 300 }, 'cm').optional(),
    waistCm: amount('Waist', { min: 30, max: 300 }, 'cm').optional(),
    hipsCm: amount('Hips', { min: 30, max: 300 }, 'cm').optional(),
    armsCm: amount('Arms', { min: 10, max: 100 }, 'cm').optional(),
    legsCm: amount('Legs', { min: 15, max: 150 }, 'cm').optional(),
  }).strict(),
});

export const MEASUREMENT_KEYS = Object.keys(measurementLogSchema.shape.body.shape);
/** The measured values (everything except the date, which comes from the filter). */
export const MEASUREMENT_FIELDS = MEASUREMENT_KEYS.filter((k) => k !== 'date');

export type MeasurementLogInput = z.infer<typeof measurementLogSchema>;
