/** Weights from a step up to the heaviest, e.g. heaviest 10 and step 2 -> [2, 4, 6, 8, 10]. Empty when the numbers make no sense. */
export const generateWeights = (heaviestKg: number, stepKg: number, maxItems = 60): number[] => {
  if (!Number.isFinite(heaviestKg) || !Number.isFinite(stepKg) || heaviestKg <= 0 || stepKg <= 0 || stepKg > heaviestKg) return [];
  if (heaviestKg / stepKg > maxItems) return [];
  const out: number[] = [];
  for (let i = 1; i * stepKg <= heaviestKg + 1e-9; i++) out.push(Math.round(i * stepKg * 100) / 100);
  return out;
};

/** The heaviest weight across all equipment, or 0 when none lists a weight. */
export const heaviestAvailableKg = (items: Array<{ availableWeightsKg?: number[] }>): number =>
  items.reduce((max, item) => Math.max(max, ...(item.availableWeightsKg ?? [0])), 0);

/** Equipment types where "heaviest weight and step" is the natural way to say what you have. */
export const STEP_WEIGHT_TYPES = ['dumbbell', 'kettlebell'] as const;
