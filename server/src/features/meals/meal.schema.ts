import { z } from 'zod';
import { LIMITS, amount, calendarDate, mealTime, text } from '../../utils/limits';
import { clientRequestIdPattern } from '../../utils/idempotency';

export const getMealLogsSchema = z.object({
  query: z.object({
    date: calendarDate()
  })
});

export const createMealLogSchema = z.object({
  body: z.object({
    name: text('Meal name', 200),
    calories: amount('Calories', LIMITS.mealCalories, 'kcal'),
    protein: amount('Protein', LIMITS.macroG, 'g').optional().default(0),
    carbs: amount('Carbs', LIMITS.macroG, 'g').optional().default(0),
    fat: amount('Fat', LIMITS.macroG, 'g').optional().default(0),
    mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    time: mealTime(),
    date: calendarDate(),
    clientRequestId: z.string().regex(clientRequestIdPattern, 'Invalid clientRequestId').optional()
  })
});

export const MEAL_CREATE_KEYS = Object.keys(createMealLogSchema.shape.body.shape);

/** Correct a logged meal: any of its fields except the day it belongs to. */
export const updateMealLogSchema = z.object({
  params: z.object({ id: z.string().min(1, 'ID is required') }),
  body: z.object({
    name: text('Meal name', 200).optional(),
    calories: amount('Calories', LIMITS.mealCalories, 'kcal').optional(),
    protein: amount('Protein', LIMITS.macroG, 'g').optional(),
    carbs: amount('Carbs', LIMITS.macroG, 'g').optional(),
    fat: amount('Fat', LIMITS.macroG, 'g').optional(),
    mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
    time: mealTime().optional()
  }).strict().refine((b) => Object.keys(b).length > 0, 'Provide at least one field')
});
export const MEAL_UPDATE_KEYS = Object.keys(updateMealLogSchema.shape.body.shape);

export const deleteMealLogSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
