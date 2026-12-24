import { z } from 'zod';
import { calendarDate } from '../../utils/limits';

export const getSummarySchema = z.object({
  query: z.object({
    date: calendarDate()
  })
});
