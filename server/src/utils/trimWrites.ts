import { AppError } from '../middleware/errorHandler';

/** String fields the Mongoose models declared with `trim: true`. `required` ones may not end up blank. */
const TRIMMED: Record<string, { required: string[]; optional: string[] }> = {
  User: { required: ['name'], optional: [] },
  Exercise: { required: ['name'], optional: ['instructions'] },
  FoodItem: { required: ['name'], optional: ['brand'] },
  MealLog: { required: ['name'], optional: [] },
  Recipe: { required: ['name'], optional: ['description'] },
  WorkoutRoutine: { required: ['name'], optional: ['description'] },
  SleepLog: { required: [], optional: ['notes'] },
  WeightLog: { required: [], optional: ['notes'] },
  WorkoutLog: { required: [], optional: ['notes'] },
};

/** Applies the old models' trimming to the data of a Prisma write (create, update, upsert, createMany). */
export const trimWriteArgs = <A>(model: string | undefined, args: A): A => {
  const rule = model ? TRIMMED[model] : undefined;
  if (!rule || !args || typeof args !== 'object') return args;
  const one = (data: any): any => {
    if (Array.isArray(data)) return data.map(one);
    if (!data || typeof data !== 'object') return data;
    const out = { ...data };
    for (const k of [...rule.required, ...rule.optional]) {
      if (typeof out[k] !== 'string') continue;
      out[k] = out[k].trim();
      if (!out[k] && rule.required.includes(k)) throw new AppError(400, 'VALIDATION_ERROR', `${k} cannot be blank`);
    }
    return out;
  };
  const next: any = { ...(args as any) };
  for (const key of ['data', 'create', 'update']) if (next[key] !== undefined) next[key] = one(next[key]);
  return next;
};
