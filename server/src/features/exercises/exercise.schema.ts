import { z } from 'zod';

export const getExercisesSchema = z.object({
  query: z.object({
    muscle: z.string().optional()
  })
});

export const createExerciseSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Name is required').max(200, 'Name can have at most 200 characters'),
    targetMuscle: z.enum(['chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'core']),
    equipment: z.enum(['dumbbell', 'barbell', 'bodyweight', 'band', 'cable', 'machine', 'other']).optional(),
    secondaryMuscles: z.array(z.string().max(100)).max(20).optional(),
    instructions: z.string().max(5000).optional()
  })
});

export const EXERCISE_CREATE_KEYS = Object.keys(createExerciseSchema.shape.body.shape);

export const deleteExerciseSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
