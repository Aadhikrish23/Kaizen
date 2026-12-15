import { AppError } from '../../middleware/errorHandler';
import { todayInTz } from '../../utils/dates';
import { detectGoalChange, isFutureDate, normalizeDate } from '../goals/goals.logic';
import { recordGoalChange } from '../goals/goals.service';
import { prisma } from '../../config/prisma';
import { toDoc } from '../../utils/doc';

/** Date columns arrive from validated input as ISO strings; Prisma wants Date objects (null clears the field). */
const withDates = (data: any) => {
  const out = { ...data };
  for (const k of ['dob', 'targetDate']) {
    if (out[k] !== undefined && out[k] !== null && !(out[k] instanceof Date)) out[k] = new Date(out[k]);
  }
  return out;
};

// Activity multipliers for Mifflin-St Jeor TDEE
const ACTIVITY_MULTIPLIERS = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extra_active: 1.9
};

export const computeTDEE = (user: {
  gender?: string;
  dob?: Date;
  heightCm?: number;
  currentWeightKg?: number;
  activityLevel?: string;
  goal?: string;
}): { tdee: number; recommendedCalories: number; recommendedProteinG: number } => {
  if (!user.heightCm || !user.currentWeightKg || !user.dob || !user.gender) {
    return { tdee: 2000, recommendedCalories: 2000, recommendedProteinG: 150 };
  }

  const ageYears = Math.floor((Date.now() - new Date(user.dob).getTime()) / (1000 * 60 * 60 * 24 * 365.25));

  // Mifflin-St Jeor BMR
  let bmr =
    user.gender === 'male'
      ? 10 * user.currentWeightKg + 6.25 * user.heightCm - 5 * ageYears + 5
      : 10 * user.currentWeightKg + 6.25 * user.heightCm - 5 * ageYears - 161;

  const multiplier = ACTIVITY_MULTIPLIERS[(user.activityLevel as keyof typeof ACTIVITY_MULTIPLIERS)] || 1.55;
  const tdee = Math.round(bmr * multiplier);

  let recommendedCalories = tdee;
  if (user.goal === 'lose_weight') recommendedCalories = tdee - 500;
  if (user.goal === 'gain_weight') recommendedCalories = tdee + 300;

  // ~2g protein per kg of bodyweight
  const recommendedProteinG = Math.round(user.currentWeightKg * 2);

  return { tdee, recommendedCalories, recommendedProteinG };
};

export const getProfile = async (userId: string) => {
  const user = toDoc(await prisma.user.findUnique({ where: { id: userId }, omit: { passwordHash: true } }));
  if (!user) throw new Error('User not found');

  const tdeeData = computeTDEE(user as any);
  return { user, tdeeData };
};

export const updateProfile = async (userId: string, data: any) => {
  const before: any = await prisma.user.findUnique({ where: { id: userId }, select: { goal: true, targetWeightKg: true, targetDate: true, currentWeightKg: true, timezone: true } });
  const snapshotBefore = { goal: before?.goal, targetWeightKg: before?.targetWeightKg, targetDate: normalizeDate(before?.targetDate) };
  const changed = detectGoalChange(snapshotBefore, data);

  // A changed target date must be a real date in the future (in the user's timezone)
  if (changed.includes('targetDate') && data.targetDate) {
    const today = todayInTz(data.timezone ?? before?.timezone);
    if (!isFutureDate(normalizeDate(data.targetDate) as string, today)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Target date must be in the future');
    }
  }

  const user = toDoc(await prisma.user.update({ where: { id: userId }, data: withDates(data), omit: { passwordHash: true } }).catch((e) => (e?.code === 'P2025' ? null : Promise.reject(e))));
  if (user && changed.length) {
    await recordGoalChange(
      userId,
      { goal: user.goal, targetWeightKg: user.targetWeightKg, targetDate: normalizeDate(user.targetDate) },
      changed,
      data.currentWeightKg ?? before?.currentWeightKg ?? null
    );
  }
  return user;
};

export const completeOnboarding = async (userId: string, data: any) => {
  const tdeeData = computeTDEE(data);

  const updateData = {
    ...data,
    calorieDailyTarget: data.calorieDailyTarget || tdeeData.recommendedCalories,
    proteinDailyTargetG: data.proteinDailyTargetG || tdeeData.recommendedProteinG,
    waterDailyTargetMl: data.waterDailyTargetMl || 2500,
    onboardingComplete: true
  };

  const before: any = await prisma.user.findUnique({ where: { id: userId }, select: { goal: true, targetWeightKg: true, targetDate: true } });
  const changed = detectGoalChange({ goal: before?.goal, targetWeightKg: before?.targetWeightKg, targetDate: normalizeDate(before?.targetDate) }, updateData);
  const user = toDoc(await prisma.user.update({ where: { id: userId }, data: withDates(updateData), omit: { passwordHash: true } }).catch((e) => (e?.code === 'P2025' ? null : Promise.reject(e))));
  if (user && changed.length) {
    await recordGoalChange(userId, { goal: user.goal, targetWeightKg: user.targetWeightKg, targetDate: normalizeDate(user.targetDate) }, changed, user.currentWeightKg ?? null);
  }
  return { user, tdeeData };
};
