import { Router, Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { idParam } from '../../middleware/idParam';
import { AppError } from '../../middleware/errorHandler';
import { createHabitSchema, doneHabitSchema, listHabitsSchema, updateHabitSchema } from './habits.schema';
import * as habits from './habits.service';

const router = Router();
router.param('id', idParam);

const userId = (req: Request): string => (req as any).user.id;
const missing = () => new AppError(404, 'NOT_FOUND', 'Habit not found');

router.get('/', protect, validateRequest(listHabitsSchema), asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await habits.listHabits(userId(req), req.query.date as string) });
}));
router.post('/', protect, validateRequest(createHabitSchema), asyncHandler(async (req: Request, res: Response) => {
  res.status(201).json({ success: true, data: await habits.createHabit(userId(req), req.body) });
}));
router.put('/:id', protect, validateRequest(updateHabitSchema), asyncHandler(async (req: Request, res: Response) => {
  const data = await habits.updateHabit(userId(req), req.params.id, req.body);
  if (!data) throw missing();
  res.json({ success: true, data });
}));
router.delete('/:id', protect, asyncHandler(async (req: Request, res: Response) => {
  if (!(await habits.deleteHabit(userId(req), req.params.id))) throw missing();
  res.json({ success: true, data: { id: req.params.id } });
}));
router.put('/:id/done', protect, validateRequest(doneHabitSchema), asyncHandler(async (req: Request, res: Response) => {
  if (!(await habits.setDone(userId(req), req.params.id, req.body.date, req.body.done))) throw missing();
  res.json({ success: true, data: { id: req.params.id, done: req.body.done } });
}));

export default router;
