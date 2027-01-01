import { z } from 'zod';
import { calendarDate, clockTime } from '../../utils/limits';

const habitBody = z.object({
  name: z.string().trim().min(1, 'Give the habit a name').max(60, 'Keep the name under 60 characters'),
  perWeek: z.number().int().min(1, 'At least once a week').max(7, 'At most 7 times a week'),
  remindAt: z.union([clockTime(), z.null()]).optional(),
});

export const listHabitsSchema = z.object({ query: z.object({ date: calendarDate() }) });
export const createHabitSchema = z.object({ body: habitBody });
export const updateHabitSchema = z.object({ body: habitBody });
export const doneHabitSchema = z.object({ body: z.object({ date: calendarDate(), done: z.boolean() }) });
