import { z } from 'zod';
import { LIMITS, amount, calendarDate, clockTime } from '../../utils/limits';
import { clientRequestIdPattern } from '../../utils/idempotency';

export const getWaterLogsSchema = z.object({
  query: z.object({
    date: calendarDate()
  })
});

export const createWaterLogSchema = z.object({
  body: z.object({
    amount: amount('Amount', LIMITS.waterMl, 'ml'),
    time: clockTime(),
    date: calendarDate(),
    // Set when the drink came from the bottle: what is left in it afterwards
    bottleLeftMl: z.number().int().min(0).max(5000).optional(),
    clientRequestId: z.string().regex(clientRequestIdPattern, 'Invalid clientRequestId').optional()
  })
});

export const WATER_CREATE_KEYS = Object.keys(createWaterLogSchema.shape.body.shape);

export const bottleSchema = z.object({
  body: z
    .object({ sizeMl: z.number().int().min(100, 'A bottle holds at least 100 ml').max(5000, 'A bottle holds at most 5000 ml'), leftMl: z.number().int().min(0) })
    .refine((b) => b.leftMl <= b.sizeMl, { message: 'More is left than the bottle holds', path: ['leftMl'] })
});

export const deleteWaterLogSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
