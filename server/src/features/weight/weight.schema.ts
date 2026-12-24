import { z } from 'zod';
import { LIMITS, amount, calendarDate, note } from '../../utils/limits';
import { clientRequestIdPattern } from '../../utils/idempotency';

export const getDailyWeightSchema = z.object({
  query: z.object({
    date: calendarDate()
  })
});

export const upsertWeightSchema = z.object({
  body: z.object({
    weight: amount('Weight', LIMITS.weightKg, 'kg'),
    date: calendarDate(),
    notes: note('Notes').optional(),
    clientRequestId: z.string().regex(clientRequestIdPattern, 'Invalid clientRequestId').optional()
  })
});

export const deleteWeightSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
