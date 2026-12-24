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
    clientRequestId: z.string().regex(clientRequestIdPattern, 'Invalid clientRequestId').optional()
  })
});

export const WATER_CREATE_KEYS = Object.keys(createWaterLogSchema.shape.body.shape);

export const deleteWaterLogSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'ID is required')
  })
});
