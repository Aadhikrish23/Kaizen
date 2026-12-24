import { z } from 'zod';
import { LIMITS, amount, text } from '../../utils/limits';

const ingredientSchema = z.object({
  foodId: z.string().optional(),
  name: text('Ingredient name', 200),
  servingSize: text('Serving size', 100),
  quantity: amount('Quantity', { min: 0.1, max: 10000 }),
  calories: amount('Calories', LIMITS.mealCalories, 'kcal'),
  protein: amount('Protein', LIMITS.macroG, 'g').default(0),
  carbs: amount('Carbs', LIMITS.macroG, 'g').default(0),
  fat: amount('Fat', LIMITS.macroG, 'g').default(0)
}).strict();

export const createRecipeSchema = z.object({
  body: z.object({
    name: z.string().min(2).max(100),
    description: z.string().max(300).optional(),
    ingredients: z.array(ingredientSchema).min(1).max(100, 'A recipe can have at most 100 ingredients')
  }).strict()
});

export const updateRecipeSchema = z.object({
  body: z.object({
    name: z.string().min(2).max(100).optional(),
    description: z.string().max(300).optional(),
    ingredients: z.array(ingredientSchema).min(1).max(100, 'A recipe can have at most 100 ingredients').optional()
  }).strict()
});

export const RECIPE_CREATE_KEYS = Object.keys(createRecipeSchema.shape.body.shape);
export const RECIPE_UPDATE_KEYS = Object.keys(updateRecipeSchema.shape.body.shape);
