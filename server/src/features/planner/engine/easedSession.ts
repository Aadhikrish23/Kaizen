import type { IPlannedExercise } from '../../workouts/plan.store';
import { neighbour, wentWell, type EasedLoad } from './bodyweightAdaptation';
import { COMPREHENSIVE_EXERCISE_CATALOG } from './exerciseCatalog';
import { ruleFromNotes, type NoteRule } from './painRules';

/**
 * The session after a note about pain or illness: the exercises the note was about are loaded easier until a later session with them
 * went well. The plan itself keeps its targets. Pure: no I/O.
 */

export interface ConcernLog {
  notes?: string | null;
  exercises: Array<{ exerciseName: string; eased?: EasedLoad; sets?: Array<{ reps?: number; completed?: boolean }> }> | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What earlier sessions (oldest first) leave open for this exercise: pain, not being well, or null. */
export const openConcern = (planned: IPlannedExercise, earlier: ConcernLog[]): NoteRule['kind'] | null => {
  let open: NoteRule['kind'] | null = null;
  for (const log of earlier) {
    const rule = ruleFromNotes(log.notes);
    const done = (log.exercises ?? []).filter(wentWell);
    if (rule?.affects(planned)) open = rule.kind;
    else if (open === 'unwell' ? done.length > 0 : done.some((e) => same(e.eased?.from ?? e.exerciseName, planned.exerciseName))) open = null;
  }
  return open;
};

const half = (n: number) => Math.max(1, Math.ceil(n / 2));

/** About two thirds of the weight, as a dumbbell the person owns where that is known. */
const lighter = (ex: IPlannedExercise, dumbbellsKg: number[]): number => {
  const goal = (ex.suggestedWeightKg ?? 0) * 0.7;
  const owned = ex.equipment === 'dumbbell' ? dumbbellsKg.filter((w) => w > 0 && w <= (ex.suggestedWeightKg ?? 0)) : [];
  if (owned.length === 0) return Math.floor(goal * 2) / 2;
  const light = owned.filter((w) => w <= goal);
  return light.length ? Math.max(...light) : Math.min(...owned);
};

export const easedLoad = (
  planned: IPlannedExercise, concern: NoteRule['kind'], day: IPlannedExercise[], dumbbellsKg: number[] = []
): { exercise: IPlannedExercise; eased: EasedLoad } => {
  const normal = `${planned.targetSets} x ${planned.targetReps}${planned.repUnit === 'seconds' ? ' s' : ''}`;
  const name = concern === 'pain' && planned.equipment === 'bodyweight' && planned.repUnit !== 'seconds' ? neighbour(planned.exerciseName, -1) : undefined;
  const version = day.some((e) => same(e.exerciseName, name ?? '')) ? undefined : COMPREHENSIVE_EXERCISE_CATALOG.find((c) => c.name === name);
  const { exerciseId: _id, ...rest } = planned; // the id belongs to the planned movement
  const exercise: IPlannedExercise = version
    ? { ...rest, exerciseName: version.name, targetMuscle: version.targetMuscle, targetSets: Math.min(2, planned.targetSets), targetReps: Math.min(8, planned.targetReps) }
    : { ...planned, targetSets: half(planned.targetSets), targetReps: half(planned.targetReps), ...(planned.suggestedWeightKg ? { suggestedWeightKg: lighter(planned, dumbbellsKg) } : {}) };
  const what = version ? `an easier version of ${planned.exerciseName} (normally ${normal})` : `less than the normal ${normal}${planned.suggestedWeightKg ? ` with ${planned.suggestedWeightKg} kg` : ''}`;
  const note = concern === 'pain'
    ? `You noted pain or an injury in an earlier session, so this is ${what}. If it still hurts, leave it out today. Once this goes well without pain, the normal one comes back.`
    : `You noted earlier that you were not well, so this is ${what}. Train only when you are well again, and after chest pain, fainting or trouble breathing only when a doctor agrees. Once an easy session goes well, the normal targets come back.`;
  return { exercise, eased: { from: planned.exerciseName, sets: exercise.targetSets, reps: exercise.targetReps, note } };
};
