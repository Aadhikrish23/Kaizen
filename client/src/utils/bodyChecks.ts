// Pure helper (no imports) so server/test can exercise it. Gives an answer while someone types; the server checks again on saving
// (server/src/utils/limits.ts and server/src/features/health/bodyRules.ts hold the same numbers).

export const BODY_RANGES = {
  heightCm: { min: 90, max: 250, label: 'Height', unit: 'cm' },
  currentWeightKg: { min: 20, max: 500, label: 'Weight', unit: 'kg' },
  targetWeightKg: { min: 25, max: 500, label: 'Target weight', unit: 'kg' },
  calorieDailyTarget: { min: 1200, max: 10000, label: 'Calorie target', unit: 'kcal' },
  proteinDailyTargetG: { min: 10, max: 500, label: 'Protein target', unit: 'g' },
  waterDailyTargetMl: { min: 500, max: 10000, label: 'Water target', unit: 'ml' },
} as const;
export type RangeField = keyof typeof BODY_RANGES;

export const UNDERWEIGHT_BMI = 18.5;

/** A sentence when a typed number is outside its range, else ''. Empty is not judged here. */
export const rangeProblem = (field: RangeField, typed: string): string => {
  if (typed.trim() === '') return '';
  const { min, max, label, unit } = BODY_RANGES[field];
  const n = Number(typed);
  return Number.isFinite(n) && n >= min && n <= max ? '' : `${label} must be between ${min} and ${max} ${unit}`;
};

/** Whole years on `today`, or null for a missing or unreadable date (YYYY-MM-DD). */
export const ageOn = (dob: string, today: Date = new Date()): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const hadBirthday = today.getMonth() + 1 > mo || (today.getMonth() + 1 === mo && today.getDate() >= d);
  return today.getFullYear() - y - (hadBirthday ? 0 : 1);
};

export const dobProblem = (dob: string, today: Date = new Date()): string => {
  const age = ageOn(dob, today);
  if (age === null) return '';
  if (age < 0) return 'Date of birth cannot be in the future';
  if (age < 13) return 'You need to be at least 13 years old to use Kaizen';
  return age > 120 ? 'Please check the date of birth' : '';
};

export const bmiOf = (weightKg: number, heightCm: number): number | null =>
  weightKg > 0 && heightCm > 0 ? weightKg / (heightCm / 100) ** 2 : null;

/** The lightest weight that is not underweight for this height, rounded up to 0.1 kg. */
export const lowestHealthyWeightKg = (heightCm: number): number => Math.ceil(UNDERWEIGHT_BMI * (heightCm / 100) ** 2 * 10 - 1e-9) / 10;

/** Weight and height that cannot belong together (usually a typing mistake or the wrong unit). */
export const bodyProblem = (weightKg: number, heightCm: number): string => {
  const bmi = bmiOf(weightKg, heightCm);
  return bmi !== null && (bmi < 8 || bmi > 150) ? `${weightKg} kg does not fit a height of ${heightCm} cm. Please check both numbers.` : '';
};

/** Why losing weight cannot be chosen, or '' when it can. */
export const weightLossProblem = (weightKg: number, heightCm: number, dob: string, today: Date = new Date()): string => {
  const age = ageOn(dob, today);
  if (age !== null && age < 18) return 'While you are under 18 your body is still growing, so Kaizen does not plan weight loss. Please talk to a doctor first.';
  const bmi = bmiOf(weightKg, heightCm);
  if (bmi !== null && bmi < UNDERWEIGHT_BMI) {
    return `At ${heightCm} cm and ${weightKg} kg you are already in the underweight range (BMI under ${UNDERWEIGHT_BMI}). Gaining or keeping your weight is the safer choice. If you are unsure, please talk to a doctor or dietitian.`;
  }
  return '';
};

/** Common public guidance for adults: lose up to about 1 kg a week, gain up to about 0.5 kg a week (same as goals.logic.ts on the server). */
const HEALTHY_WEEKLY_KG = { lose: 1, gain: 0.5 };

/** A sentence when a target asks for a faster change than is healthy, or for a very high weight; else ''. `today` is YYYY-MM-DD. */
export const goalWarning = (current: number, target: number, targetDate: string, today: string, heightCm: number): string => {
  if (!current || !target || current === target) return '';
  if (target > current && heightCm && target / (heightCm / 100) ** 2 >= 30) {
    return `${target} kg is a very high weight for a height of ${heightCm} cm (BMI 30 or more). Please choose a lower target, or talk to a doctor or dietitian.`;
  }
  if (!targetDate || targetDate <= today) return '';
  const start = Date.parse(`${today}T00:00:00Z`);
  const kg = Math.abs(target - current);
  const perWeek = kg / (Math.round((Date.parse(`${targetDate}T00:00:00Z`) - start) / 86400000) / 7);
  const most = target < current ? HEALTHY_WEEKLY_KG.lose : HEALTHY_WEEKLY_KG.gain;
  if (perWeek <= most * 1.05) return '';
  const verb = target < current ? 'lose' : 'gain';
  const realistic = new Date(start + Math.ceil((kg / most) * 7) * 86400000).toISOString().slice(0, 10);
  return `To reach ${target} kg by ${targetDate} you would have to ${verb} ${Math.round(perWeek * 10) / 10} kg a week. Up to about ${most} kg a week is healthy for most adults, so ${realistic} or later is more realistic.`;
};

/**
 * A question when a weight differs from the one before by more than a person can gain or lose in that time (about 5 kg from water, clothes
 * and another scale, plus 1.5 kg a week); else ''. Usually a typing mistake. `previous.date` is missing for a weight typed in the profile.
 */
export const weightJumpQuestion = (kg: number, date: string, previous?: { weight: number; date?: string } | null): string => {
  if (!kg || !previous?.weight) return '';
  const difference = Math.round((kg - previous.weight) * 10) / 10;
  const weeks = previous.date ? Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.parse(`${previous.date}T00:00:00Z`)) / 604800000 : 0;
  const plausible = previous.date ? 5 + 1.5 * weeks : 10;
  if (!(Math.abs(difference) > plausible)) return '';
  const change = `${Math.abs(difference)} kg ${difference > 0 ? 'more' : 'less'} than ${previous.date ? `on ${previous.date}` : 'the weight in your profile'} (${previous.weight} kg)`;
  return `${kg} kg is ${change}. Is that right? If your weight really changed that fast, please talk to a doctor.`;
};

/** The weigh-in to compare a new one with: the nearest in time on another day. */
export const nearestWeighIn = <W extends { date: string; weight: number }>(weighIns: W[], date: string): W | null => {
  const distance = (w: W) => Math.abs(Date.parse(w.date) - Date.parse(date));
  return weighIns.filter((w) => w.date !== date).reduce<W | null>((best, w) => (!best || distance(w) < distance(best) ? w : best), null);
};

export interface Targets { currentWeightKg: number; heightCm: number; targetWeightKg: number; targetDate: string; calorieDailyTarget: number; tdee: number | null }

/** Questions to ask before saving targets that are allowed but unusual, often a typing mistake. Empty when nothing stands out. */
export const unusualTargets = (t: Targets, today: string): string[] => {
  const questions: string[] = [];
  const goal = goalWarning(t.currentWeightKg, t.targetWeightKg, t.targetDate, today, t.heightCm);
  if (goal) questions.push(goal);
  else if (t.currentWeightKg && t.targetWeightKg && !t.heightCm && Math.abs(t.targetWeightKg - t.currentWeightKg) > t.currentWeightKg * 0.4) {
    questions.push(`A target of ${t.targetWeightKg} kg is very far from your weight of ${t.currentWeightKg} kg.`);
  }
  if (t.calorieDailyTarget > (t.tdee ? t.tdee + 1000 : 4000)) {
    const usual = t.tdee ? `the about ${t.tdee} kcal your body uses` : 'most adults need';
    questions.push(`${t.calorieDailyTarget} kcal a day is far more than ${usual}. Eating that much every day makes most people gain weight fast.`);
  }
  return questions;
};
