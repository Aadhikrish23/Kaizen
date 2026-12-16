import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { exerciseScope } from '../search/search.query';

export const getExercises = async (userId?: string, muscle?: string) => {
    const where: any = muscle ? { AND: [{ targetMuscle: String(muscle) }, exerciseScope(userId)] } : exerciseScope(userId);
  return toDocs(await prisma.exercise.findMany({ where, orderBy: { name: 'asc' } }));
};

export const createExercise = async (data: any) => {
    const exercise = await prisma.exercise.create({
    data: {
      name: String(data.name).trim(),
      userId: data.userId,
      targetMuscle: data.targetMuscle,
      equipment: data.equipment || 'dumbbell',
      secondaryMuscles: data.secondaryMuscles || [],
      instructions: data.instructions,
      gifUrl: data.gifUrl,
      imageUrl: data.imageUrl,
      difficulty: data.difficulty || 'intermediate'
    }
  });
  return toDoc(exercise);
};

export const deleteExercise = async (id: string, userId: string) => {
  return deleteOwned(prisma.exercise, { id, userId });
};
