import { z } from 'zod';
import { amount, calendarDate, clockTime, note } from '../../utils/limits';
import { clientRequestIdPattern } from '../../utils/idempotency';

const minutes = amount('Sleep minutes', { min: 0, max: 1440 });

export const upsertSleepSchema = z.object({
  body: z.object({
    date: calendarDate(),
    bedtime: clockTime('Bedtime'),
    wakeTime: clockTime('Wake time'),
    durationMinutes: minutes.optional(),
    quality: z.number().min(0).max(5).optional(), // 0 = not rated
    deepSleepMinutes: minutes.optional(),
    remSleepMinutes: minutes.optional(),
    lightSleepMinutes: minutes.optional(),
    awakeMinutes: minutes.optional(),
    notes: note('Notes').optional(),
    clientRequestId: z.string().regex(clientRequestIdPattern, 'Invalid clientRequestId').optional()
  }).refine((b) => b.bedtime !== b.wakeTime || (b.durationMinutes ?? 0) > 0, { path: ['wakeTime'], message: 'Bedtime and wake time are the same. Please enter when you woke up.' })
});

export const getSleepByDateSchema = z.object({
  query: z.object({
    date: calendarDate()
  })
});

export const getSleepRangeSchema = z.object({
  query: z.object({
    startDate: calendarDate('Start date').optional(),
    endDate: calendarDate('End date').optional()
  })
});

export const deleteSleepSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});

export type UpsertSleepInput = z.infer<typeof upsertSleepSchema>['body'];
