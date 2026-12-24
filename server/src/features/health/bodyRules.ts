import { LIMITS } from '../../utils/limits';

/**
 * Simple safety rules around body weight and calorie targets, based on widely published public guidance for adults:
 * a body mass index under 18.5 counts as underweight (WHO), and eating less than about 1200 kcal (women) or 1500 kcal (men) a day
 * should only happen with medical supervision. The app never replaces a doctor: it refuses targets that go against this and says so.
 */
export const UNDERWEIGHT_BMI = 18.5;
export const ADULT_AGE = 18;

export interface Body {
  gender?: string | null;
  dob?: Date | string | null;
  heightCm?: number | null;
  currentWeightKg?: number | null;
  activityLevel?: string | null;
  goal?: string | null;
  targetWeightKg?: number | null;
  calorieDailyTarget?: number | null;
}

export const bmiOf = (weightKg?: number | null, heightCm?: number | null): number | null =>
  weightKg && heightCm ? weightKg / (heightCm / 100) ** 2 : null;

/** The lightest weight that is not underweight for this height, rounded up to 0.1 kg. */
export const lowestHealthyWeightKg = (heightCm: number): number => Math.ceil(UNDERWEIGHT_BMI * (heightCm / 100) ** 2 * 10 - 1e-9) / 10;

/** Whole years between a date of birth and `now`, or null for a missing or unreadable date. */
export const ageOf = (dob?: Date | string | null, now: Date = new Date()): number | null => {
  if (!dob) return null;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const hadBirthday = now.getUTCMonth() > born.getUTCMonth() || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() >= born.getUTCDate());
  return now.getUTCFullYear() - born.getUTCFullYear() - (hadBirthday ? 0 : 1);
};

const isMinor = (body: Body): boolean => {
  const age = ageOf(body.dob);
  return age !== null && age < ADULT_AGE;
};

/** The BMI ranges are for adults; children and teenagers are judged differently (by age), so they are never labelled here. */
export const isUnderweight = (body: Body): boolean => {
  const bmi = bmiOf(body.currentWeightKg, body.heightCm);
  return bmi !== null && bmi < UNDERWEIGHT_BMI && !isMinor(body);
};

/** Nobody is given, or can set, a daily target below this. */
export const calorieFloor = (gender?: string | null): number => (gender === 'male' ? 1500 : LIMITS.calorieTarget.min);

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extra_active: 1.9,
};

/** Estimated daily energy use (Mifflin-St Jeor), or null when height, weight, age or sex is missing or out of range. */
export const estimateTdee = (body: Body): number | null => {
  const age = ageOf(body.dob);
  const { heightCm, currentWeightKg, gender } = body;
  const inRange = (v: number | null | undefined, r: { min: number; max: number }) => typeof v === 'number' && v >= r.min && v <= r.max;
  if (!gender || !inRange(heightCm, LIMITS.heightCm) || !inRange(currentWeightKg, LIMITS.weightKg) || !inRange(age, LIMITS.ageYears)) return null;
  const bmr = 10 * currentWeightKg! + 6.25 * heightCm! - 5 * age! + (gender === 'male' ? 5 : -161);
  return Math.round(bmr * (ACTIVITY_MULTIPLIERS[body.activityLevel ?? ''] ?? 1.55));
};

/** Under this many calories a day the lowest safe amount depends on the person, so their details are needed first. */
export const LOW_CALORIES = 1500;

/** What is missing to tell whether eating less is safe for this person, in plain words. */
export const missingDetails = (body: Body): string[] =>
  [!body.dob && 'date of birth', !body.gender && 'gender', !body.heightCm && 'height', !body.currentWeightKg && 'weight'].filter((x): x is string => !!x);

/** True when this person should not eat less than they use, whatever goal is stored. */
export const mustNotEatLess = (body: Body): boolean => isUnderweight(body) || isMinor(body);

/** The lowest daily calorie target that makes sense for this person. */
export const minimumCalories = (body: Body): number => {
  const floor = calorieFloor(body.gender);
  return mustNotEatLess(body) ? Math.max(floor, estimateTdee(body) ?? floor) : floor;
};

/** The stored daily target, never below the safe minimum (rows saved before these rules can hold less). */
export const safeCalorieTarget = (body: Body, fallback = 2000): number => {
  const stored = body.calorieDailyTarget;
  if (typeof stored !== 'number' || !Number.isFinite(stored)) return fallback;
  return Math.min(LIMITS.calorieTarget.max, Math.max(stored, minimumCalories(body)));
};

const SEE_DOCTOR = 'If you are unsure what is right for you, please talk to a doctor or dietitian.';

export interface BodyProblem { path: string; message: string }

/**
 * Check a change to the profile. `after` is the profile as it would be saved, `patch` only what the person sent. Only what they are
 * changing is judged, so an older profile can still be opened and corrected, and a true weight can always be recorded.
 */
export const findBodyProblem = (after: Body, patch: Body, before: Body = {}): BodyProblem | null => {
  const changes = (k: keyof Body) => patch[k] !== undefined && patch[k] !== null && patch[k] !== before[k];
  const bodyChanged = changes('heightCm') || changes('currentWeightKg');
  const bmi = bmiOf(after.currentWeightKg, after.heightCm);

  if (bodyChanged && bmi !== null && (bmi < 8 || bmi > 150)) {
    return { path: 'currentWeightKg', message: `${after.currentWeightKg} kg does not fit a height of ${after.heightCm} cm. Please check both numbers and their units.` };
  }

  // A weight-loss goal is judged when it is chosen, and again when a changed height or date of birth makes it unsafe. A true weight
  // alone is always accepted: the calorie target then follows the safe minimum.
  const day = (d: Body['dob']) => (d ? new Date(d).toISOString().slice(0, 10) : '');
  const factsChanged = changes('heightCm') || (changes('dob') && day(patch.dob) !== day(before.dob));
  const picksWeightLoss =
    after.goal === 'lose_weight' && (factsChanged || (patch.goal === 'lose_weight' && (changes('goal') || bodyChanged || changes('dob'))));
  if (picksWeightLoss && isUnderweight(after)) {
    return {
      path: 'goal',
      message: `At ${after.heightCm} cm and ${after.currentWeightKg} kg you are already in the underweight range (BMI under ${UNDERWEIGHT_BMI}), so Kaizen cannot plan weight loss for you. Gaining or keeping your weight is the safer choice. ${SEE_DOCTOR}`,
    };
  }
  if (picksWeightLoss && isMinor(after)) {
    return { path: 'goal', message: 'While you are under 18 your body is still growing, so Kaizen does not plan weight loss. Please talk to a doctor first if you want to lose weight.' };
  }

  // A first step up from a very low weight is fine; aiming for (or further into) underweight is not.
  const target = after.targetWeightKg;
  const targetSent = patch.targetWeightKg !== undefined && patch.targetWeightKg !== null && (changes('targetWeightKg') || bodyChanged);
  const isStepUp = !!target && !!after.currentWeightKg && target >= after.currentWeightKg;
  if (targetSent && target && isMinor(after) && after.currentWeightKg && !isStepUp) {
    return { path: 'targetWeightKg', message: 'While you are under 18 your body is still growing, so Kaizen does not plan a lower weight. Please talk to a doctor first.' };
  }
  if (targetSent && target && after.heightCm && !isMinor(after)) {
    const lowest = lowestHealthyWeightKg(after.heightCm);
    if (target < lowest && !isStepUp) {
      return { path: 'targetWeightKg', message: `A target of ${target} kg would be underweight for a height of ${after.heightCm} cm. Please choose ${lowest} kg or more. ${SEE_DOCTOR}` };
    }
  }

  if (changes('calorieDailyTarget')) {
    const lowest = minimumCalories(after);
    if (after.calorieDailyTarget! < lowest) {
      return {
        path: 'calorieDailyTarget',
        message: mustNotEatLess(after)
          ? `Your body needs about ${lowest} kcal a day, and eating less is not a good idea for you right now. Please choose ${lowest} kcal or more. ${SEE_DOCTOR}`
          : `Please choose a daily target of ${lowest} kcal or more. Eating less than that should only happen with medical advice.`,
      };
    }
  }

  // Asked only when someone wants to eat less: everything else works without these details
  const missing = missingDetails(after);
  if (missing.length > 0) {
    const list = missing.length < 2 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`;
    const please = `Please add your ${list} to your profile first, so that Kaizen can work out`;
    if (patch.goal === 'lose_weight' && changes('goal')) return { path: 'goal', message: `${please} a weight-loss plan that is safe for you.` };
    if (changes('calorieDailyTarget') && after.calorieDailyTarget! < LOW_CALORIES) {
      return { path: 'calorieDailyTarget', message: `${please} whether less than ${LOW_CALORIES} kcal a day is enough for you.` };
    }
  }
  return null;
};

/** A short, kind notice for a profile that is underweight (null otherwise), shown where targets are shown. */
export const bodyNotice = (body: Body): string | null =>
  isUnderweight(body)
    ? `At ${body.heightCm} cm and ${body.currentWeightKg} kg you are in the underweight range (BMI under ${UNDERWEIGHT_BMI}). Your calorie target is set so that you do not eat too little.${body.goal === 'lose_weight' ? ' Your goal is still to lose weight, but Kaizen does not plan that while you are underweight: please change it in your profile.' : ''} ${SEE_DOCTOR}`
    : null;
