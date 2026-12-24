import { z } from 'zod';
import { LIMITS, amount, calendarDate, note, text } from '../../utils/limits';

export const configurePlanSchema = z.object({
  body: z.object({
    daysPerWeek: z.number().int().min(2).max(6).default(3),
    sessionDurationMinutes: z.number().int().min(20).max(120).default(45),
    durationPolicy: z.enum(['approximate_target', 'hard_ceiling', 'compact_efficient']).default('approximate_target'),
    splitStyle: z.enum(['full_body', 'upper_lower', 'ppl', 'home_dumbbell']).default('full_body'),
    experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).default('beginner'),
    targetFocus: z.enum(['hypertrophy', 'strength', 'fat_loss', 'general_fitness']).default('general_fitness'),
    preferredDays: z.array(z.string().max(20)).max(7).optional(),
    // What the person can do today: the most push-ups in a row with good form (0 is a normal answer)
    maxPushups: z.number().int().min(0).max(200).optional(),
    maxPullups: z.number().int().min(0).max(100).optional(),
  }),
});

export const adaptPlanSchema = z.object({
  body: z.object({
    date: calendarDate().optional(),
    force: z.boolean().optional(),
  }),
});

export const activateDaySchema = z.object({
  body: z.object({
    dayNumber: z.number().int().min(1).max(7),
    date: calendarDate().optional(),
    force: z.boolean().optional(),
  }),
});

/** What one plan can hold. */
export const PLAN_LIMITS = { exercisesPerDay: 30, daysPerWeek: 7 } as const;
export const TOO_MANY_EXERCISES = `A day can have at most ${PLAN_LIMITS.exercisesPerDay} exercises`;

const exerciseId = z.string().max(64, 'Unknown exercise');
// Only the embedded player the app shows; the empty text means there is no video
const videoUrl = z.string().max(200).regex(/^(?:https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/[\w-]+)?$/, 'This is not a video address Kaizen can show');

export const swapExerciseSchema = z.object({
  body: z.object({
    dayNumber: z.number().int().min(1).max(7),
    exerciseIndex: z.number().int().min(0).max(20),
    newExerciseId: exerciseId.min(1),
  }),
});

export const plannedExerciseSchema = z.object({
  exerciseId: exerciseId.optional(),
  exerciseName: text('Exercise name', 200),
  targetMuscle: z.string().max(100).default('chest'),
  equipment: z.string().max(100).default('bodyweight'),
  targetSets: z.number().int().min(1).max(20, 'An exercise can have at most 20 sets').default(3),
  targetReps: z.number().int().min(1).max(LIMITS.reps.max, `At most ${LIMITS.reps.max} repetitions`).default(10),
  suggestedWeightKg: amount('Weight', LIMITS.liftKg, 'kg').default(0),
  restSeconds: z.number().int().min(0).max(3600).default(60),
  videoUrl: videoUrl.optional(),
  formTips: z.array(z.string().max(1000)).max(20).optional(),
  notes: note('Notes').optional(),
  movementPattern: z.string().max(100).optional(),
  repUnit: z.enum(['reps', 'seconds']).optional(),
  minReps: z.number().min(0).max(LIMITS.reps.max).optional(),
  maxReps: z.number().min(0).max(LIMITS.reps.max).optional(),
  rpeTarget: z.number().min(0).max(10).optional(),
  isConditioning: z.boolean().optional(),
  needsCalibration: z.boolean().optional(),
});


export const conditioningProtocolSchema = z.object({
  rounds: z.number().int().min(1).max(50),
  workSeconds: z.number().int().min(5).max(3600),
  restSeconds: z.number().int().min(0).max(3600),
  roundRestSeconds: z.number().int().min(0).max(3600),
  structureType: z.enum(['circuit', 'interval', 'density']).default('circuit'),
});

export const plannedDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(7),
  dayName: text('Day name', 50),
  isRestDay: z.boolean().default(false),
  title: text('Title', 200),
  focus: z.string().max(200).default('Strength & Conditioning'),
  targetMuscles: z.array(z.string().max(100)).max(50).default([]),
  estimatedDurationMinutes: z.number().int().min(0).max(1440).default(45),
  exercises: z.array(plannedExerciseSchema).max(PLAN_LIMITS.exercisesPerDay, TOO_MANY_EXERCISES).default([]),
  conditioningProtocol: conditioningProtocolSchema.optional(),
  unresolvedSlots: z.array(z.string().max(200)).max(30).optional(),
});

export const saveCustomPlanSchema = z.object({
  body: z.object({
    programName: text('Plan name', 200).optional(),
    daysPerWeek: z.number().int().min(1).max(7).optional(),
    schedule: z
      .array(plannedDaySchema)
      .max(PLAN_LIMITS.daysPerWeek, 'A plan has at most 7 days')
      .refine((days) => new Set(days.map((d) => d.dayNumber)).size === days.length, 'Each day of the week can be in the plan only once'),
  }),
});

export const addExerciseToDaySchema = z.object({
  body: z.object({
    dayNumber: z.number().int().min(1).max(7),
    exercise: plannedExerciseSchema,
  }),
});

export const removeExerciseFromDaySchema = z.object({
  body: z.object({
    dayNumber: z.number().int().min(1).max(7),
    exerciseIndex: z.number().int().min(0),
  }),
});


