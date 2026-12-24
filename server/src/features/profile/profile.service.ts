import { AppError } from '../../middleware/errorHandler';
import { todayInTz } from '../../utils/dates';
import { detectGoalChange, isFutureDate, normalizeDate } from '../goals/goals.logic';
import { recordGoalChange } from '../goals/goals.service';
import { prisma } from '../../config/prisma';
import { toDoc } from '../../utils/doc';
import { LIMITS } from '../../utils/limits';
import { Body, bodyNotice, estimateTdee, findBodyProblem, minimumCalories } from '../health/bodyRules';

/** Date columns arrive from validated input as ISO strings; Prisma wants Date objects (null clears the field). */
const withDates = (data: any) => {
  const out = { ...data };
  for (const k of ['dob', 'targetDate']) {
    if (out[k] !== undefined && out[k] !== null && !(out[k] instanceof Date)) out[k] = new Date(out[k]);
  }
  return out;
};

/** Estimated needs and suggested targets. The suggestion never goes below the safe minimum for this person (see bodyRules). */
export const computeTDEE = (user: Body): { tdee: number; recommendedCalories: number; recommendedProteinG: number; notice: string | null } => {
  const tdee = estimateTdee(user);
  if (tdee === null) return { tdee: 2000, recommendedCalories: 2000, recommendedProteinG: 150, notice: null };

  let recommendedCalories = tdee;
  if (user.goal === 'lose_weight') recommendedCalories = tdee - 500;
  if (user.goal === 'gain_weight') recommendedCalories = tdee + 300;

  // ~2g protein per kg of bodyweight
  const recommendedProteinG = Math.min(LIMITS.proteinTargetG.max, Math.round(user.currentWeightKg! * 2));

  return {
    tdee,
    recommendedCalories: Math.min(LIMITS.calorieTarget.max, Math.max(recommendedCalories, minimumCalories(user))),
    recommendedProteinG,
    notice: bodyNotice(user),
  };
};

const BODY_FIELDS = {
  gender: true, dob: true, heightCm: true, currentWeightKg: true, activityLevel: true, goal: true, targetWeightKg: true, calorieDailyTarget: true,
} as const;

const refuseUnsafeChange = (before: Body, patch: Body) => {
  const problem = findBodyProblem({ ...before, ...patch }, patch, before);
  if (problem) throw new AppError(400, 'VALIDATION_ERROR', problem.message, [problem]);
};

export const getProfile = async (userId: string) => {
  const user = toDoc(await prisma.user.findUnique({ where: { id: userId }, omit: { passwordHash: true } }));
  if (!user) throw new Error('User not found');

  const tdeeData = computeTDEE(user as any);
  return { user, tdeeData };
};

export const updateProfile = async (userId: string, data: any) => {
  const before: any = await prisma.user.findUnique({ where: { id: userId }, select: { ...BODY_FIELDS, targetDate: true, timezone: true } });
  const snapshotBefore = { goal: before?.goal, targetWeightKg: before?.targetWeightKg, targetDate: normalizeDate(before?.targetDate) };
  const changed = detectGoalChange(snapshotBefore, data);
  refuseUnsafeChange(before ?? {}, data);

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
  const before: any = await prisma.user.findUnique({ where: { id: userId }, select: { ...BODY_FIELDS, targetDate: true } });
  // Onboarding describes the whole body, so nothing stored earlier (a skipped or older attempt) may excuse a value
  refuseUnsafeChange({}, data);
  const tdeeData = computeTDEE(data);

  const updateData = {
    ...data,
    calorieDailyTarget: data.calorieDailyTarget || tdeeData.recommendedCalories,
    proteinDailyTargetG: data.proteinDailyTargetG || tdeeData.recommendedProteinG,
    waterDailyTargetMl: data.waterDailyTargetMl || 2500,
    onboardingComplete: true
  };

  const changed = detectGoalChange({ goal: before?.goal, targetWeightKg: before?.targetWeightKg, targetDate: normalizeDate(before?.targetDate) }, updateData);
  const user = toDoc(await prisma.user.update({ where: { id: userId }, data: withDates(updateData), omit: { passwordHash: true } }).catch((e) => (e?.code === 'P2025' ? null : Promise.reject(e))));
  if (user && changed.length) {
    await recordGoalChange(userId, { goal: user.goal, targetWeightKg: user.targetWeightKg, targetDate: normalizeDate(user.targetDate) }, changed, user.currentWeightKg ?? null);
  }
  return { user, tdeeData };
};
