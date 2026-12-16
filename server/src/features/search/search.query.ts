
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
export const SEARCH_GROUP_LIMIT = 8;

/**
 * Turn raw user input into the literal text to search for (matched case-insensitively with `containsLiteral`).
 * Input is trimmed and collapsed; objects, arrays and out-of-range lengths yield null.
 */
export const buildNameMatcher = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const q = raw.trim().replace(/\s+/g, ' ');
  if (q.length < SEARCH_MIN_LENGTH || q.length > SEARCH_MAX_LENGTH) return null;
  return q;
};

// Per-user scoping: global catalog rows plus the caller's own rows. A missing/invalid user never matches others' data.
// Prisma drops `undefined` filters, so a missing user must narrow to the global catalog, never widen to everyone's rows.
export const foodScope = (userId: unknown) =>
  typeof userId === 'string' && userId ? { OR: [{ isCustom: false }, { userId, isCustom: true }] } : { isCustom: false };
export const exerciseScope = (userId: unknown) =>
  typeof userId === 'string' && userId ? { OR: [{ userId: null }, { userId }] } : { userId: null };

export const toFoodResult = (f: any) => ({ id: String(f.id ?? f._id), name: f.name, brand: f.brand ?? undefined, servingSize: f.servingSize, calories: f.calories, basis: f.basis ?? undefined });
export const toRecipeResult = (r: any) => ({ id: String(r.id ?? r._id), name: r.name, totalCalories: r.totalCalories, servings: r.servings });
export const toExerciseResult = (e: any) => ({ id: String(e.id ?? e._id), name: e.name, targetMuscle: e.targetMuscle, equipment: e.equipment });
export const toRoutineResult = (r: any) => ({ id: String(r.id ?? r._id), name: r.name, exercisesCount: Array.isArray(r.exercises) ? r.exercises.length : 0 });
