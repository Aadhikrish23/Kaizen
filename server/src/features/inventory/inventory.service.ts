import { todayForUser } from '../../utils/userTimezone';
import { prisma, isUniqueViolation } from '../../config/prisma';
import { toDoc } from '../../utils/doc';

export interface IEquipmentItem {
  id: string;
  type: 'dumbbell' | 'barbell' | 'plates' | 'bench' | 'pullup_bar' | 'bands' | 'cable' | 'machine' | 'kettlebell' | 'other';
  name: string;
  availableWeightsKg: number[];
  platePairsKg?: number[];
  barbellWeightKg?: number;
  notes?: string;
}
export interface IWorkingWeightHistory { date: string; weightKg: number; reps: number; rpe?: number }
export interface IExerciseWorkingWeight {
  exerciseName: string;
  exerciseId?: string;
  currentWeightKg: number;
  targetReps: number;
  lastUsedDate: string;
  history: IWorkingWeightHistory[];
}
/** The inventory as the API returns it (row plus `_id`; `confirmed` is absent on legacy rows). */
export interface IUserInventory {
  _id: string;
  id: string;
  userId: string;
  equipment: IEquipmentItem[];
  workingWeights: IExerciseWorkingWeight[];
  confirmed?: boolean;
  createdAt: Date;
  updatedAt: Date;
}
const asInventory = (row: any): IUserInventory => toDoc(row) as IUserInventory;

/**
 * A new user starts with an empty, unconfirmed inventory: we do not assume any equipment.
 * Legacy inventories (created before the `confirmed` flag existed) have no value and count as confirmed.
 */
export const inventoryNeedsSetup = (inv: { confirmed?: boolean | null } | null | undefined): boolean =>
  !!inv && inv.confirmed === false;

export const toInventoryResponse = (inv: IUserInventory) => ({
  ...inv,
  needsSetup: inventoryNeedsSetup(inv),
});

export const getUserInventory = async (userId: string): Promise<IUserInventory> => {
  let inventory = asInventory(await prisma.userInventory.findUnique({ where: { userId } }));
  if (!inventory) {
    try {
            inventory = asInventory(await prisma.userInventory.create({ data: { userId, equipment: [], confirmed: false, workingWeights: [] } }));
    } catch (err: any) {
      if (isUniqueViolation(err)) {
        inventory = asInventory(await prisma.userInventory.findUnique({ where: { userId } }));
      } else {
        throw err;
      }
    }
  }
  return inventory!;
};

export const updateUserInventory = async (
    userId: string,
  equipment: IEquipmentItem[]
): Promise<IUserInventory> => {
  // confirmed: the user explicitly chose this equipment (possibly none = bodyweight only)
  return asInventory(
    await prisma.userInventory.upsert({
      where: { userId },
      create: { userId, equipment: equipment as any, confirmed: true, workingWeights: [] },
      update: { equipment: equipment as any, confirmed: true },
    })
  );
};

export const recordWorkingWeight = async (
  userId: string,
  data: {
    exerciseName: string;
    exerciseId?: string;
    currentWeightKg: number;
    targetReps?: number;
    date?: string;
    rpe?: number;
  }
): Promise<IUserInventory> => {
    await getUserInventory(userId);
  const logDate = data.date || (await todayForUser(userId));
  const targetReps = data.targetReps || 10;

    // Read-modify-write on the JSON column under a row lock, so two concurrent saves cannot overwrite each other
  return prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT 1 FROM kaizen.user_inventories WHERE user_id = ${userId} FOR UPDATE`;
  const inventory = asInventory(await tx.userInventory.findUnique({ where: { userId } }));
  const existingIdx = inventory.workingWeights.findIndex(
    ww => ww.exerciseName.trim().toLowerCase() === data.exerciseName.trim().toLowerCase()
  );

  const historyEntry = {
    date: logDate,
    weightKg: data.currentWeightKg,
    reps: targetReps,
    rpe: data.rpe
  };

  if (existingIdx >= 0) {
    const existing = inventory.workingWeights[existingIdx];
    existing.currentWeightKg = data.currentWeightKg;
    existing.targetReps = targetReps;
    existing.lastUsedDate = logDate;
    if (data.exerciseId) existing.exerciseId = data.exerciseId;
    if (!existing.history) existing.history = [];
    existing.history.push(historyEntry);
    if (existing.history.length > 50) {
      existing.history = existing.history.slice(-50);
    }
  } else {
    inventory.workingWeights.push({
      exerciseName: data.exerciseName,
      exerciseId: data.exerciseId,
      currentWeightKg: data.currentWeightKg,
      targetReps,
      lastUsedDate: logDate,
      history: [historyEntry]
    });
  }

    return asInventory(await tx.userInventory.update({ where: { userId }, data: { workingWeights: inventory.workingWeights as any } }));
  });
};
