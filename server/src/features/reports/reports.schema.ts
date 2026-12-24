import { z } from 'zod';
import { isRealDate } from '../../utils/limits';

export { isRealDate };

export const reportsSchema = z.object({
  query: z.object({
    period: z.enum(['daily', 'weekly', 'monthly']),
    date: z.string().refine(isRealDate, 'date must be a real calendar date in YYYY-MM-DD format').optional(),
  }),
});
