import { z } from 'zod';
import { LIMITS, amount, calendarDate, note, text } from '../../utils/limits';

export const getWorkoutScheduleSchema = z.object({ query: z.object({ date: calendarDate().optional() }) });

export const getWorkoutsSchema = z.object({
  query: z.object({
    date: calendarDate().optional()
  })
});

const workoutSetSchema = z.object({
  setNumber: z.number().int().min(1).max(LIMITS.setsPerExercise, `An exercise can have at most ${LIMITS.setsPerExercise} sets`),
  weightKg: amount('Weight', LIMITS.liftKg, 'kg'),
  reps: amount('Reps', LIMITS.reps),
  rpe: amount('Effort', { min: 1, max: 10 }).optional(),
  completed: z.boolean().optional()
});

const workoutExerciseSchema = z.object({
  exerciseId: z.string().optional(),
  exerciseName: text('Exercise name', 200),
  targetMuscle: text('Target muscle', 100),
  repUnit: z.enum(['reps', 'seconds']).optional(), // timed exercises keep their seconds in `reps`
  // Set when the planned exercise was loaded easier after a note about pain or illness: what it stands for and what was asked
  eased: z.object({ from: text('Exercise name', 200), sets: z.number().int().min(1).max(LIMITS.setsPerExercise), reps: amount('Reps', LIMITS.reps), note: z.string().max(500) }).optional(),
  sets: z.array(workoutSetSchema).max(LIMITS.setsPerExercise, `An exercise can have at most ${LIMITS.setsPerExercise} sets`)
});

export const createWorkoutSchema = z.object({
  body: z.object({
    date: calendarDate(),
    splitName: text('Workout name', 200),
    muscleGroups: z.array(z.string().max(100)).max(50).optional(),
    exercises: z.array(workoutExerciseSchema).max(LIMITS.exercisesPerWorkout, `A workout can have at most ${LIMITS.exercisesPerWorkout} exercises`),
    durationMinutes: amount('Duration', LIMITS.workoutMinutes, 'minutes').optional(),
    notes: note('Notes').optional(),
    // The `updatedAt` of the workout the client started from (null: there was none). When given, a newer save is not overwritten (409).
    baseUpdatedAt: z.string().max(40).nullable().optional()
  })
});

export const deleteWorkoutSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
