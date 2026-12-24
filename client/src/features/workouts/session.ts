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

/** Ticked sets without a number. They are saved, but nothing counts them, so the person is told. */
export const blankTickedSets = (exercises: SessionExercise[]): number =>
  exercises.reduce((n, ex) => n + ex.sets.filter((s) => s.completed && !(s.reps > 0)).length, 0);

interface PastLog { date: string; exercises?: SessionExercise[] | null }

/** Whole days between the last workout with a ticked set and `today`, or null when there was none. */
export const daysSinceTraining = (logs: PastLog[], today: string): number | null => {
  const last = logs.filter((l) => l.date < today && sessionTotals(l.exercises ?? []).sets > 0).map((l) => l.date).sort().pop();
  return last ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86400000) : null;
};

export const LONG_BREAK_DAYS = 14;

/** A kind word after some days or weeks without training; '' when there is nothing to say. */
export const welcomeBack = (days: number | null): string => {
  if (days === null || days < 6) return '';
  if (days < LONG_BREAK_DAYS) return `Good to see you again after ${days} days. Just carry on with today's workout: missed days do not have to be made up.`;
  const weeks = Math.floor(days / 7);
  return `Welcome back! Your last workout was ${weeks} weeks ago, and that is fine. Take it easy today: do about half of the sets, stop each one while it still feels easy, and expect to be a little sore tomorrow. You will be back where you were sooner than the first time.`;
};

/** About half of the sets of every exercise, for the first session after a long break. */
export const halveSets = <E extends SessionExercise>(exercises: E[]): E[] => exercises.map((ex) => ({ ...ex, sets: ex.sets.slice(0, Math.ceil(ex.sets.length / 2)) }));

interface Noted { date: string; exerciseName?: string; auto?: { careful?: 'pain' | 'unwell' } }

/** Before a session: what the note of an earlier one (the last two weeks) said about pain or feeling unwell. '' when nothing did since. */
export const carefulReminder = (entries: Noted[], names: string[], today: string): string => {
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - 14 * 86400000).toISOString().slice(0, 10);
  const planned = new Set(names.map((n) => n.trim().toLowerCase()));
  const latest = new Map<string, Noted>();
  for (const e of entries) {
    const key = e.exerciseName?.trim().toLowerCase();
    if (!key || !e.auto || !planned.has(key) || e.date >= today || e.date < oldest) continue;
    if (!latest.has(key) || latest.get(key)!.date < e.date) latest.set(key, e);
  }
  const noted = [...latest.values()];
  if (noted.some((e) => e.auto?.careful === 'unwell')) return 'In your last session you noted that you were not well. Train only when you are well again, and start with a short, easy session.';
  const pain = noted.filter((e) => e.auto?.careful === 'pain').map((e) => e.exerciseName);
  if (pain.length === 0) return '';
  return `Last time you noted pain. If it still hurts, leave these out today: ${pain.join(', ')}. If it is gone, start with fewer repetitions. If it goes on for more than a few days, see a doctor.`;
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
