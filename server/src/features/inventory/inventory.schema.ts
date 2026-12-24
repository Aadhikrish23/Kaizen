import { z } from 'zod';
import { LIMITS, amount, calendarDate, note, text } from '../../utils/limits';

export const equipmentItemSchema = z.object({
  id: text('Id', 100),
  type: z.enum(['dumbbell', 'barbell', 'plates', 'bench', 'pullup_bar', 'bands', 'cable', 'machine', 'kettlebell', 'other']),
  name: text('Name', 200),
  availableWeightsKg: z.array(amount('Weight', LIMITS.liftKg, 'kg')).max(500),
  platePairsKg: z.array(amount('Weight', LIMITS.liftKg, 'kg')).max(500).optional(),
  barbellWeightKg: amount('Bar weight', LIMITS.liftKg, 'kg').optional(),
  notes: note('Notes').optional(),
});

export const updateInventorySchema = z.object({
  body: z.object({
    equipment: z.array(equipmentItemSchema).max(100, 'At most 100 pieces of equipment'),
  }),
});

export const recordWorkingWeightSchema = z.object({
  body: z.object({
    exerciseName: text('Exercise name', 200),
    exerciseId: z.string().optional(),
    currentWeightKg: amount('Weight', LIMITS.liftKg, 'kg'),
    targetReps: z.number().min(1).max(LIMITS.reps.max).optional(),
    date: calendarDate().optional(),
    rpe: z.number().min(1).max(10).optional(),
  }),
});
