import { prisma } from '../../config/prisma';
import { containsLiteral } from '../../utils/likeMatch';
import { nameMatches } from '../../utils/nameMatch';
import {
  SEARCH_GROUP_LIMIT, buildNameMatcher, exerciseScope, foodScope,
  toExerciseResult, toFoodResult, toRecipeResult, toRoutineResult,
} from './search.query';

export interface SearchResults {
  foods: ReturnType<typeof toFoodResult>[];
  recipes: ReturnType<typeof toRecipeResult>[];
  exercises: ReturnType<typeof toExerciseResult>[];
  routines: ReturnType<typeof toRoutineResult>[];
}

const EMPTY: SearchResults = { foods: [], recipes: [], exercises: [], routines: [] };

/**
 * Grouped search across foods, recipes, exercises and routines. Recipes and routines are per-user only (there is no
 * public-recipe concept in the data model); foods and exercises are the global catalog plus the user's own rows.
 */
export const globalSearch = async (userId: string, rawQuery: unknown): Promise<SearchResults> => {
  const matcher = buildNameMatcher(rawQuery);
  if (!matcher || !userId) return { ...EMPTY };

  const name = containsLiteral(matcher);
  const take = SEARCH_GROUP_LIMIT;
  const [foods, recipes, exercises, routines] = await Promise.all([
    prisma.foodItem.findMany({ where: { AND: [foodScope(userId), { OR: [{ name }, { brand: name }] }] }, take }),
    prisma.recipe.findMany({ where: { userId, name }, take }),
    // A short list (the catalog and the person's own), so it is matched here: "push up" also finds "Push-Ups"
    prisma.exercise.findMany({ where: exerciseScope(userId), select: { id: true, name: true, targetMuscle: true, equipment: true }, orderBy: { name: 'asc' } })
      .then((rows) => rows.filter((e) => nameMatches(e.name, matcher)).slice(0, take)),
    prisma.workoutRoutine.findMany({ where: { userId, name }, take }),
  ]);

  return {
    foods: foods.map(toFoodResult),
    recipes: recipes.map(toRecipeResult),
    exercises: exercises.map(toExerciseResult),
    routines: routines.map(toRoutineResult),
  };
};
