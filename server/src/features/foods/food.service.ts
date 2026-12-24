import { AppError } from '../../middleware/errorHandler';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { containsLiteral } from '../../utils/likeMatch';
import { foodScope } from '../search/search.query';
import { pickAllowed } from '../../utils/pickAllowed';
import { FOOD_CREATE_KEYS } from './food.schema';


export const searchFoods = async (userId: string, query: string, limit = 20) => {
  // Search global foods OR user's custom foods
    const where: any = { AND: [foodScope(userId)] };
  if (query) where.AND.push({ name: containsLiteral(String(query)) });
  // Global items first, then alphabetical
  return toDocs(await prisma.foodItem.findMany({ where, take: limit, orderBy: [{ isCustom: 'asc' }, { name: 'asc' }] }));
};

export const createCustomFood = async (userId: string, data: any) => {
    const food = await prisma.foodItem.create({
    data: {
      protein: 0, carbs: 0, fat: 0, // left out: none given
      ...(pickAllowed(data, FOOD_CREATE_KEYS) as any),
      userId,
      isCustom: true
    }
  });
  return toDoc(food);
};

export const deleteCustomFood = async (userId: string, foodId: string) => {
  const food = await deleteOwned(prisma.foodItem, { id: foodId, userId, isCustom: true });
  if (!food) {
    throw new AppError(404, 'NOT_FOUND', 'Food not found or you do not have permission to delete it');
  }
  return food;
};
