import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { AppError } from '../../middleware/errorHandler';
import { pickAllowed } from '../../utils/pickAllowed';
import {
  buildAuditEntry, buildStats, changedFields, foodSearchFilter, globalFoodFilter, userSearchFilter, selfModificationError, lastAdminError, toPublicFood, toPublicUser, AdminUserPatch, AuditAction,
} from './admin.logic';
import { FOOD_WRITE_KEYS, USER_PATCH_KEYS } from './admin.schema';

const audit = (input: Parameters<typeof buildAuditEntry>[0]) => {
  const e: any = buildAuditEntry(input);
  return prisma.adminAuditLog.create({
    data: {
      adminId: String(e.adminId), action: e.action, targetType: e.targetType, targetId: String(e.targetId),
      before: e.before ?? Prisma.DbNull, after: e.after ?? Prisma.DbNull,
    },
  });
};

export const getStats = async () => {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const models: Record<string, any> = { meals: prisma.mealLog, water: prisma.waterLog, weight: prisma.weightLog, sleep: prisma.sleepLog, workouts: prisma.workoutLog };
  const names = Object.keys(models);
  const [totalUsers, ...rest] = await Promise.all([
    prisma.user.count(),
    ...names.map((n) => models[n].count()),
    ...names.map((n) => models[n].count({ where: { createdAt: { gte: since } } })),
    ...names.map((n) => models[n].findMany({ where: { createdAt: { gte: since } }, distinct: ['userId'], select: { userId: true } }).then((r: any[]) => r.map((x) => x.userId))),
  ]);
  const totals: Record<string, number> = {};
  const last7: Record<string, number> = {};
  const active: unknown[] = [];
  names.forEach((n, i) => {
    totals[n] = rest[i] as number;
    last7[n] = rest[names.length + i] as number;
    active.push(...(rest[2 * names.length + i] as unknown[]));
  });
  return buildStats({ totalUsers, activeUserIds: active, totals, last7 });
};

export const listUsers = async (page: number, limit: number, q?: string) => {
  const filter = userSearchFilter(q);
  const [rows, total] = await Promise.all([
        prisma.user.findMany({
      where: filter as any,
      select: { id: true, email: true, name: true, role: true, isActive: true, onboardingComplete: true, timezone: true, createdAt: true, updatedAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where: filter as any }),
  ]);
  return { users: toDocs(rows).map(toPublicUser), page, limit, total };
};

export const updateUser = async (actorId: string, targetId: string, patchInput: unknown) => {
  const patch = pickAllowed(patchInput, USER_PATCH_KEYS) as AdminUserPatch;
  const blocked = selfModificationError(actorId, targetId, patch);
  if (blocked) throw new AppError(400, 'SELF_MODIFICATION_FORBIDDEN', blocked);

  const before: any = await prisma.user.findUnique({ where: { id: targetId }, select: { email: true, name: true, role: true, isActive: true } });
  if (!before) throw new AppError(404, 'NOT_FOUND', 'User not found');

  const targetIsActiveAdmin = before.role === 'admin' && before.isActive !== false;
  const otherActiveAdmins = targetIsActiveAdmin
    ? await prisma.user.count({ where: { id: { not: targetId }, role: 'admin', isActive: { not: false } } })
    : 0;
  const lastAdmin = lastAdminError(patch, { otherActiveAdmins, targetIsActiveAdmin });
  if (lastAdmin) throw new AppError(409, 'LAST_ADMIN', lastAdmin);

    // Deactivation also revokes every refresh token so no session can be renewed (one transaction: both or neither)
  const updated: any = toDoc(
    await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: targetId },
        data: patch as any,
        select: { id: true, email: true, name: true, role: true, isActive: true, onboardingComplete: true, timezone: true, createdAt: true, updatedAt: true },
      });
      if (patch.isActive === false) await tx.refreshToken.deleteMany({ where: { userId: targetId } });
      return u;
    })
  );

  const diff = changedFields({ role: before.role, isActive: before.isActive !== false }, patch as Record<string, unknown>);
  await audit({ adminId: actorId, action: 'user.update', targetType: 'user', targetId, ...diff });
  return toPublicUser(updated);
};

export const listFoods = async (page: number, limit: number, q?: string) => {
  const filter = foodSearchFilter(q);
  const [rows, total] = await Promise.all([
        prisma.foodItem.findMany({ where: filter as any, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
    prisma.foodItem.count({ where: filter as any }),
  ]);
  return { foods: toDocs(rows).map(toPublicFood), page, limit, total };
};

export const createFood = async (actorId: string, input: unknown) => {
  const data = pickAllowed(input, FOOD_WRITE_KEYS);
  // isCustom/userId/source are server-owned: admin foods are always global
  const food: any = toDoc(await prisma.foodItem.create({ data: { ...(data as any), isCustom: false, source: 'local' } }));
  await audit({ adminId: actorId, action: 'food.create', targetType: 'food', targetId: String(food._id), after: data });
  return toPublicFood(food);
};

export const updateFood = async (actorId: string, id: string, input: unknown) => {
  const data = pickAllowed(input, FOOD_WRITE_KEYS);
    const before: any = toDoc(await prisma.foodItem.findFirst({ where: globalFoodFilter({ id }) as any }));
  if (!before) throw new AppError(404, 'NOT_FOUND', 'Global food not found'); // custom foods are never reachable here
  await prisma.foodItem.updateMany({ where: globalFoodFilter({ id }) as any, data: data as any });
  const updated: any = toDoc(await prisma.foodItem.findFirst({ where: globalFoodFilter({ id }) as any }));
  const diff = changedFields(before, data);
  await audit({ adminId: actorId, action: 'food.update', targetType: 'food', targetId: id, ...diff });
  return toPublicFood(updated);
};

export const deleteFood = async (actorId: string, id: string) => {
  const before: any = toDoc(await prisma.foodItem.findFirst({ where: globalFoodFilter({ id }) as any }));
  if (before) await prisma.foodItem.deleteMany({ where: globalFoodFilter({ id }) as any });
  if (!before) throw new AppError(404, 'NOT_FOUND', 'Global food not found');
  await audit({ adminId: actorId, action: 'food.delete', targetType: 'food', targetId: id, before: toPublicFood(before) as any });
};

export type { AuditAction };
