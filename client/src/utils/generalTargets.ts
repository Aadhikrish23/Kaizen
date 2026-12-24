// Pure (no imports), so server/test can exercise it.

interface Body { dob?: string | null; gender?: string | null; heightCm?: number | null; currentWeightKg?: number | null }

/** Which details are missing to work out targets for this person, in plain words. Empty when the targets can be personal. */
export const missingForTargets = (user: Body): string[] =>
  [!user.dob && 'date of birth', !user.gender && 'gender', !user.heightCm && 'height', !user.currentWeightKg && 'weight'].filter((x): x is string => !!x);

/** "height", "height and weight", "gender, height and weight" */
export const listInWords = (items: string[]): string => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
