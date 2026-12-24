import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import * as workoutService from './workout.service';
import { SuccessResponse } from '../../types/api';
import { AppError } from '../../middleware/errorHandler';
import { symptomReply } from '../ai/symptoms';
import { ruleFromNotes } from '../planner/engine/painRules';

export const getSchedule = asyncHandler(async (req: Request, res: Response) => {
  // @ts-ignore
  const userId = req.user?.id;
  const data = await workoutService.getSchedule(userId, req.query.date as string | undefined);
  const response: SuccessResponse<typeof data> = {
    success: true,
    data
  };
  res.json(response);
});

export const getWorkouts = asyncHandler(async (req: Request, res: Response) => {
  const { date } = req.query;
  // @ts-ignore
  const userId = req.user.id;
  const data = await workoutService.getWorkouts(userId, date as string);
  
  const response: SuccessResponse<typeof data> = {
    success: true,
    data
  };
  res.json(response);
});

export const createWorkout = asyncHandler(async (req: Request, res: Response) => {
  // @ts-ignore
  const userId = req.user.id;
  const saved = await workoutService.createOrUpdateWorkout({ ...req.body, userId });
  // A note such as "knee pain, had to stop" gets the same fixed answer as in the advisor
  const safetyNotice = ruleFromNotes(req.body.notes) && symptomReply(String(req.body.notes));
  const data = safetyNotice ? { ...saved, safetyNotice } : saved;

  const response: SuccessResponse<typeof data> = {
    success: true,
    data
  };
  res.status(201).json(response);
});

export const deleteWorkout = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  // @ts-ignore
  const userId = req.user.id;
  const deleted = await workoutService.deleteWorkout(id, userId);
  
  if (!deleted) {
    throw new AppError(404, 'NOT_FOUND', 'Workout log not found');
  }

  const response: SuccessResponse<{ id: string; deleted: any }> = {
    success: true,
    data: { id, deleted }
  };
  res.json(response);
});
