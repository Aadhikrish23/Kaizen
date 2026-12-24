
import { pickAllowed } from '../../utils/pickAllowed';
import { ROUTINE_KEYS } from './routine.schema';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs, withSubIds } from '../../utils/doc';
import { deleteOwned, updateOwned } from '../../utils/ownedOps';

export interface IRoutineExercise {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle: string;
  sets: number; // Target number of sets
  targetReps: string; // e.g., "8-12"
}

/** A routine as the API returns it (row plus `_id`). */
export type IWorkoutRoutine = any;

export const createRoutine = async (
  userId: string,
  name: string,
  description?: string,
  exercises: IRoutineExercise[] = []
): Promise<IWorkoutRoutine> => {
    return toDoc(await prisma.workoutRoutine.create({ data: { userId, name: name.trim(), description: description?.trim(), exercises: withSubIds(exercises) as any } }));
};

export const getRoutinesByUser = async (userId: string): Promise<IWorkoutRoutine[]> => {
  return toDocs(await prisma.workoutRoutine.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }));
};

export const getRoutineById = async (
    id: string,
  userId: string
): Promise<IWorkoutRoutine | null> => {
  return toDoc(await prisma.workoutRoutine.findFirst({ where: { id, userId } }));
};

export const updateRoutine = async (
  id: string,
    userId: string,
  updateData: Partial<IWorkoutRoutine>
): Promise<IWorkoutRoutine | null> => {
  // Only these fields are client-writable; userId, _id and timestamps can never be set here
    const allowed = pickAllowed(updateData, ROUTINE_KEYS) as Record<string, any>;
  if (Array.isArray(allowed.exercises)) allowed.exercises = withSubIds(allowed.exercises);
  return updateOwned(prisma.workoutRoutine, { id, userId }, allowed);
};

export const deleteRoutine = async (
    id: string,
  userId: string
): Promise<IWorkoutRoutine | null> => {
  return deleteOwned(prisma.workoutRoutine, { id, userId });
};
