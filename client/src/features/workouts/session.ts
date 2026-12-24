// Pure helpers of the workout screen (no imports) so server/test can exercise them.

export interface SessionSet { setNumber: number; weightKg: number; reps: number; rpe?: number; completed: boolean }
export interface SessionExercise { exerciseName: string; repUnit?: 'reps' | 'seconds'; sets: SessionSet[] }

// Logs saved before the unit was stored: the names of held exercises in the catalog
const HELD = /\b(?:plank|hold|wall sit|l-sit)\b/i;
export const isTimed = (ex: { exerciseName: string; repUnit?: string }): boolean => (ex.repUnit ? ex.repUnit === 'seconds' : HELD.test(ex.exerciseName));

export interface SessionTotals { exercises: number; sets: number; reps: number; seconds: number; volumeKg: number }

/** What is ticked as done. */
export const sessionTotals = (exercises: SessionExercise[]): SessionTotals => {
  const t: SessionTotals = { exercises: 0, sets: 0, reps: 0, seconds: 0, volumeKg: 0 };
  for (const ex of exercises) {
    const done = ex.sets.filter((s) => s.completed && s.reps > 0); // a ticked set without a number was not done
    if (done.length === 0) continue;
    t.exercises += 1;
    t.sets += done.length;
    for (const s of done) {
      t[isTimed(ex) ? 'seconds' : 'reps'] += s.reps;
      t.volumeKg += s.weightKg * s.reps;
    }
  }
  return t;
};

/** "3 sets, 18 reps, 40 s held, 120 kg": only the parts that exist. */
export const describeTotals = (t: Pick<SessionTotals, 'sets' | 'reps' | 'seconds' | 'volumeKg'>): string => {
  if (t.sets === 0) return 'No sets done yet';
  return [
    `${t.sets} set${t.sets === 1 ? '' : 's'}`,
    t.reps > 0 && `${t.reps} rep${t.reps === 1 ? '' : 's'}`,
    t.seconds > 0 && `${t.seconds} s held`,
    t.volumeKg > 0 && `${(Math.round(t.volumeKg * 10) / 10).toLocaleString('en-US')} kg`,
  ].filter(Boolean).join(', ');
};

/** The first value that cannot be saved, naming the exercise and the set; '' when all are fine. */
export const setProblem = (exercises: SessionExercise[]): string => {
  for (const ex of exercises) {
    for (const s of ex.sets) {
      const where = `Set ${s.setNumber} of ${ex.exerciseName}`;
      if (!(s.weightKg >= 0 && s.weightKg <= 1000)) return `${where}: the weight must be from 0 to 1000 kg.`;
      if (!(s.reps >= 0 && s.reps <= 1000)) return `${where}: ${isTimed(ex) ? 'the seconds' : 'the repetitions'} must be from 0 to 1000.`;
      if (s.rpe !== undefined && s.rpe !== null && !(s.rpe >= 1 && s.rpe <= 10)) return `${where}: the effort must be from 1 to 10.`;
    }
  }
  return '';
};

/** Work typed in but not saved yet, kept on this device per person and day. */
export interface Draft<E = SessionExercise> {
  splitName: string;
  exercises: E[];
  duration: string;
  notes: string;
  /** `updatedAt` of the saved workout this started from, null when there was none. */
  baseUpdatedAt: string | null;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const keyOf = (userId: string, date: string) => `kaizen_workout_draft:${userId}:${date}`;

export const readDraft = <E = SessionExercise>(store: Store, userId: string, date: string): Draft<E> | null => {
  try {
    const d = JSON.parse(store.getItem(keyOf(userId, date)) ?? 'null');
    return d && Array.isArray(d.exercises) && d.exercises.every((e: any) => e && Array.isArray(e.sets)) ? d : null;
  } catch {
    return null; // blocked storage or unreadable: there is no draft
  }
};
/** False when it could not be kept (storage full or blocked). */
export const writeDraft = <E = SessionExercise>(store: Store, userId: string, date: string, draft: Draft<E>): boolean => {
  try {
    store.setItem(keyOf(userId, date), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
};
export const removeDraft = (store: Store, userId: string, date: string): void => {
  try { store.removeItem(keyOf(userId, date)); } catch { /* nothing kept */ }
};
export const hasCompletedSets = (draft: Draft<SessionExercise> | null): boolean => !!draft && draft.exercises.some((e) => e.sets.some((s) => s.completed));
