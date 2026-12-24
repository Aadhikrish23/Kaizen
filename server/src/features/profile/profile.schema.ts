import { z } from 'zod';
import { pickAllowed } from '../../utils/pickAllowed';
import { isValidTimezone } from '../../utils/dates';
import { LIMITS, amount, isRealDate, text } from '../../utils/limits';
import { ageOf } from '../health/bodyRules';

const ACTIVITY_LEVELS = ['sedentary', 'lightly_active', 'moderately_active', 'very_active', 'extra_active'] as const;
const GOALS = ['lose_weight', 'gain_weight', 'maintain_weight'] as const;

// Accepts a plain date or an ISO timestamp (the client sends back what the API returned)
const dateOfBirth = z
  .string()
  .refine((v) => isRealDate(v.slice(0, 10)) && !Number.isNaN(new Date(v).getTime()), 'Date of birth must be a real date')
  .refine((v) => {
    const age = ageOf(v);
    return age !== null && age >= LIMITS.ageYears.min && age <= LIMITS.ageYears.max;
  }, `Please check your date of birth: Kaizen is for people aged ${LIMITS.ageYears.min} to ${LIMITS.ageYears.max}`);

const heightCm = amount('Height', LIMITS.heightCm, 'cm');
const currentWeightKg = amount('Weight', LIMITS.weightKg, 'kg');
const targetWeightKg = amount('Target weight', LIMITS.targetWeightKg, 'kg');
const calorieDailyTarget = amount('Daily calorie target', LIMITS.calorieTarget, 'kcal');
const proteinDailyTargetG = amount('Daily protein target', LIMITS.proteinTargetG, 'g');
const waterDailyTargetMl = amount('Daily water target', LIMITS.waterTargetMl, 'ml');

export const updateProfileSchema = z.object({
  body: z.object({
    name: text('Name', 100).min(2, 'Name must be at least 2 characters').optional(),
    dob: dateOfBirth.optional(),
    gender: z.enum(['male', 'female', 'other']).optional(),
    heightCm: heightCm.optional(),
    currentWeightKg: currentWeightKg.optional(),
    activityLevel: z.enum(ACTIVITY_LEVELS).optional(),
    goal: z.enum(GOALS).optional(),
    targetWeightKg: targetWeightKg.optional(),
    // Real calendar date; the "must be in the future" rule needs the user's timezone and is checked in the service
    targetDate: z.string().refine(isRealDate, 'Target date must be a real date in YYYY-MM-DD format').optional(),
    calorieDailyTarget: calorieDailyTarget.optional(),
    proteinDailyTargetG: proteinDailyTargetG.optional(),
    waterDailyTargetMl: waterDailyTargetMl.optional(),
    units: z.enum(['metric', 'imperial']).optional(),
    timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').optional(),
    // The client's "skip onboarding" sets this; it can only ever be turned on from here, never off or to other values
    onboardingComplete: z.literal(true).optional()
  }).strict() // unknown keys (email, role, passwordHash, xp, ...) are rejected, not silently stored
});

export const completeOnboardingSchema = z.object({
  body: z.object({
    dob: dateOfBirth,
    gender: z.enum(['male', 'female', 'other']),
    heightCm,
    currentWeightKg,
    activityLevel: z.enum(ACTIVITY_LEVELS),
    goal: z.enum(GOALS),
    targetWeightKg: targetWeightKg.optional(),
    calorieDailyTarget: calorieDailyTarget.optional(),
    proteinDailyTargetG: proteinDailyTargetG.optional(),
    waterDailyTargetMl: waterDailyTargetMl.optional()
  }).strict()
});

/** The body data the calorie calculator works with; every field may be missing, but not impossible. */
export const tdeeSchema = z.object({
  body: z.object({
    dob: dateOfBirth.nullish(),
    gender: z.enum(['male', 'female', 'other']).nullish(),
    heightCm: heightCm.nullish(),
    currentWeightKg: currentWeightKg.nullish(),
    activityLevel: z.enum(ACTIVITY_LEVELS).nullish(),
    goal: z.enum(GOALS).nullish()
  })
});

/** Keys a client may write through each endpoint (derived from the schemas, so they cannot drift). */
export const PROFILE_UPDATE_KEYS = Object.keys(updateProfileSchema.shape.body.shape);
export const ONBOARDING_KEYS = Object.keys(completeOnboardingSchema.shape.body.shape);

export { pickAllowed };
