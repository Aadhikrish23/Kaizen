import { round1 } from '../../utils/numbers';
import { COMPREHENSIVE_EXERCISE_CATALOG } from '../planner/engine/exerciseCatalog';

const TIMED_NAMES = new Set(COMPREHENSIVE_EXERCISE_CATALOG.filter((e) => e.isTimeBased).map((e) => e.name.toLowerCase()));

/** Total volume of a workout: weight x reps over the completed sets (the old WorkoutLog pre-save hook). */
export const computeVolumeKg = (exercises: unknown): number => {
  let volume = 0;
  if (Array.isArray(exercises)) {
    for (const ex of exercises) {
      if (ex && Array.isArray(ex.sets)) {
        for (const s of ex.sets) {
          if (s && s.completed) volume += (Number(s.weightKg) || 0) * (Number(s.reps) || 0);
        }
      }
    }
  }
  return round1(volume);
};

export interface PerformedTotals { exercises: number; sets: number; reps: number; seconds: number }

/** What was really done: exercises with at least one ticked set, their ticked sets, and the repetitions or seconds in them. */
export const summarizePerformed = (exercises: unknown): PerformedTotals => {
  const total: PerformedTotals = { exercises: 0, sets: 0, reps: 0, seconds: 0 };
  for (const ex of Array.isArray(exercises) ? exercises : []) {
    const done = (Array.isArray(ex?.sets) ? ex.sets : []).filter((s: any) => s?.completed && Number(s.reps) > 0); // a ticked set without a number was not done
    if (done.length === 0) continue;
    total.exercises += 1;
    total.sets += done.length;
    total[isTimed(ex) ? 'seconds' : 'reps'] += done.reduce((sum: number, s: any) => sum + (Number(s.reps) || 0), 0);
  }
  return total;
};

/** Logs saved before the unit was stored are recognised by the catalog name. */
export const isTimed = (ex: { exerciseName?: string; repUnit?: string }): boolean =>
  ex.repUnit ? ex.repUnit === 'seconds' : TIMED_NAMES.has(String(ex.exerciseName ?? '').trim().toLowerCase());
