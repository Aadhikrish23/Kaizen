import { z } from 'zod';
import { LIMITS, amount } from '../../utils/limits';

export const createFoodSchema = z.object({
  body: z.object({
    name: z.string().min(2).max(100),
    brand: z.string().max(100).optional(),
    servingSize: z.string().min(1).max(50),
    calories: amount('Calories', LIMITS.mealCalories, 'kcal'),
    protein: amount('Protein', LIMITS.macroG, 'g').default(0),
    carbs: amount('Carbs', LIMITS.macroG, 'g').default(0),
    fat: amount('Fat', LIMITS.macroG, 'g').default(0),
  })
});

export const FOOD_CREATE_KEYS = Object.keys(createFoodSchema.shape.body.shape);

export const searchFoodSchema = z.object({
  query: z.object({
    q: z.string().min(1).optional(),
    limit: z.string().optional()
  })
});
