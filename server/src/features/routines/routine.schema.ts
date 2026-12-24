import { z } from 'zod';
import { LIMITS, note, text } from '../../utils/limits';
import { isValidId } from '../../utils/ids';

export const routineExerciseSchema = z.object({
  exerciseId: z.string().refine(val => isValidId(val), {
    message: 'Invalid exerciseId'
  }).optional(),
  exerciseName: text('Exercise name', 200),
  targetMuscle: text('Target muscle', 100),
  sets: z.number().int().min(1, 'Must have at least 1 set').max(LIMITS.setsPerExercise, `At most ${LIMITS.setsPerExercise} sets`),
  targetReps: text('Target reps', 50)
}).strict();

export const workoutRoutineSchema = z.object({
  body: z.object({
    name: text('Routine name', 100).trim(),
    description: note('Description').trim().optional(),
    exercises: z.array(routineExerciseSchema).max(LIMITS.exercisesPerWorkout, `At most ${LIMITS.exercisesPerWorkout} exercises`).optional()
  }).strict(), // unknown keys (userId, _id, createdAt, ...) are rejected, not stored
});

export const ROUTINE_KEYS = Object.keys(workoutRoutineSchema.shape.body.shape);

export type WorkoutRoutineInput = z.infer<typeof workoutRoutineSchema>;
