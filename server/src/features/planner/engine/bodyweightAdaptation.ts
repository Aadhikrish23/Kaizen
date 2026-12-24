import type { IAdaptationUndo, IDailyAdaptation, IPlannedDay, IPlannedExercise } from '../../workouts/plan.store';
import { COMPREHENSIVE_EXERCISE_CATALOG } from './exerciseCatalog';
import type { ExerciseCatalogItem } from './movementModel';
import type { NoteRule } from './painRules';

/**
 * Progression for training without weights: after a logged session the next target goes up a little, stays, or goes down, and very
 * easy or very hard movements move along a ladder of easier and harder versions. Pure: no I/O.
 */

/** Easiest first. Only movements from the catalog that need nothing but the floor, a wall, a table or (second row) a bar. */
export const BODYWEIGHT_LADDERS: string[][] = [
  ['Wall Push-Ups', 'Incline Push-Ups (Hands Elevated)', 'Push-Ups (Standard / Deficit)', 'Diamond Push-Ups'],
  ['Negative Pull-Ups (Eccentric)', 'Pull-Ups / Chin-Ups'],
];

const MAX_SETS = 4;
const SECONDS_CEILING = 60;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const catalogItem = (name: string): ExerciseCatalogItem | undefined => COMPREHENSIVE_EXERCISE_CATALOG.find((c) => same(c.name, name));

/** The next easier (-1) or harder (+1) version of a movement, or undefined at the end of a ladder. */
export const neighbour = (name: string, step: 1 | -1): string | undefined => {
  for (const ladder of BODYWEIGHT_LADDERS) {
    const at = ladder.findIndex((n) => same(n, name));
    if (at >= 0) return ladder[at + step];
  }
  return undefined;
};

export interface LoggedSet { reps?: number; completed?: boolean; rpe?: number }
export interface NextTarget {
  direction: 'up' | 'hold' | 'down';
  exerciseName: string;
  targetSets: number;
  targetReps: number;
  reason: string;
}

/** What to aim for next time, or null when the session does not say enough (not every planned set was ticked). */
export const nextBodyweightTarget = (planned: IPlannedExercise, sets: LoggedSet[]): NextTarget | null => {
  const done = sets.filter((s) => s.completed && Number(s.reps) > 0); // a ticked set left blank says nothing about how it went
  if (done.length === 0 || done.length < planned.targetSets) return null;

  const name = planned.exerciseName;
  const timed = planned.repUnit === 'seconds';
  const unit = timed ? ' s' : '';
  const target = planned.targetReps;
  const values = done.map((s) => Number(s.reps) || 0);
  const average = values.reduce((a, b) => a + b, 0) / values.length;
  const rpes = done.filter((s) => typeof s.rpe === 'number').map((s) => s.rpe as number);
  const allOut = rpes.length > 0 && rpes.reduce((a, b) => a + b, 0) / rpes.length >= 9.5;
  const plan = (sets_: number, reps: number, name_ = name) => `${sets_} x ${reps}${unit} ${name_}`;
  const result = (direction: NextTarget['direction'], targetSets: number, targetReps: number, reason: string, exerciseName = name): NextTarget =>
    ({ direction, exerciseName, targetSets, targetReps, reason });

  if (values.every((v) => v >= target)) {
    if (allOut) return result('hold', planned.targetSets, target, `You did ${plan(planned.targetSets, target)}, but it took everything you had. Stay here until it feels easier.`);
    const range = catalogItem(name)?.defaultRepRange;
    const ceiling = timed ? SECONDS_CEILING : Math.max(range?.max ?? 15, 12);
    if (target < ceiling) {
      const next = Math.min(ceiling, target + (timed ? 5 : target < 8 ? 1 : 2));
      return result('up', planned.targetSets, next, `You did every set (${plan(planned.targetSets, target)}). Next time: ${planned.targetSets} x ${next}${unit}.`);
    }
    const harder = neighbour(name, 1);
    if (harder) return result('up', 3, 5, `${plan(planned.targetSets, target)} is no longer hard for you. Next time try the harder version: ${plan(3, 5, harder)}.`, harder);
    if (planned.targetSets < MAX_SETS) {
      return result('up', planned.targetSets + 1, target, `You did every set (${plan(planned.targetSets, target)}). Next time add one more set: ${planned.targetSets + 1} x ${target}${unit}.`);
    }
    return result('hold', planned.targetSets, target, `You have reached the top target for ${name}. Make it harder by going slower: take 3 seconds on the way down.`);
  }

  if (average < target * 0.8) {
    const easier = neighbour(name, -1);
    if (!timed && average < 4 && easier) {
      return result('down', 3, 8, `${name} was too hard for now (about ${Math.round(average)} of ${target}). Next time do the easier version, which trains the same muscles: ${plan(3, 8, easier)}.`, easier);
    }
    const lower = timed ? Math.max(5, Math.floor(average / 5) * 5) : Math.max(1, Math.floor(average));
    if (lower < target) {
      return result('down', planned.targetSets, lower, `You managed about ${Math.round(average)} of ${target}${unit}. Next time: ${planned.targetSets} x ${lower}${unit}, so that every one is clean. It goes up again from there.`);
    }
  }
  return result('hold', planned.targetSets, target, `Nearly there. Keep ${planned.targetSets} x ${target}${unit} until you manage every set.`);
};

const isBodyweight = (ex: IPlannedExercise) => ex.equipment === 'bodyweight' && !ex.suggestedWeightKg && !ex.isConditioning;

const applyTo = (ex: IPlannedExercise, next: NextTarget): IPlannedExercise => {
  if (same(ex.exerciseName, next.exerciseName)) return { ...ex, targetSets: next.targetSets, targetReps: next.targetReps };
  const item = catalogItem(next.exerciseName)!;
  const { exerciseId: _old, ...rest } = ex; // the id belongs to the old movement; the caller looks up the new one
  return {
    ...rest, exerciseName: item.name, targetMuscle: item.targetMuscle, equipment: item.equipment, targetSets: next.targetSets, targetReps: next.targetReps,
    repUnit: 'reps', restSeconds: item.defaultRestSeconds, videoUrl: item.videoUrl, formTips: item.formTips, notes: item.instructions, movementPattern: item.movementPattern,
  };
};

const undoEntry = (schedule: IPlannedDay[], undo: IAdaptationUndo) => {
  for (const { dayNumber, exercise } of undo.before) {
    const day = schedule.find((d) => d.dayNumber === dayNumber);
    const at = day?.exercises.findIndex((e) => same(e.exerciseName, undo.after.exerciseName) && e.targetReps === undo.after.targetReps && e.targetSets === undo.after.targetSets) ?? -1;
    if (day && at >= 0) day.exercises[at] = exercise;
  }
};

/** What to say instead of a harder target when the note of that session mentions pain or feeling unwell. */
const carefulReason = (name: string, kind: NoteRule['kind'], bodyweight: boolean): string => {
  if (kind === 'unwell') return 'You noted that you were not well, so nothing gets harder. Rest first, and start again with an easy session once you are well: the next one is loaded with about half of everything.';
  const easier = bodyweight ? neighbour(name, -1) : undefined;
  return `You noted pain in this session, so this does not get harder. Leave it out until the pain is gone, then start again with ${easier ? `an easier version (${easier})` : bodyweight ? 'fewer repetitions' : 'less weight and fewer repetitions'}. The next session is loaded that way.`;
};

/** Kept with an exercise that was loaded easier (easedSession.ts): which planned one it stands for, and what was asked instead. */
export interface EasedLoad { from: string; sets: number; reps: number; note: string }

/** An eased exercise went well when all that was asked was done; a normal one when at least one set was. */
export const wentWell = ({ eased, sets = [] }: { eased?: EasedLoad; sets?: Array<{ reps?: number; completed?: boolean }> }): boolean =>
  sets.filter((s) => s.completed && Number(s.reps) >= Math.max(1, eased?.reps ?? 1)).length >= (eased?.sets ?? 1);

/** After an eased session: the normal target comes back when it went well, otherwise the next one stays easy. */
const afterEased = (planned: IPlannedExercise, eased: EasedLoad, sets: LoggedSet[]): NextTarget | null => {
  if (!sets.some((s) => s.completed && Number(s.reps) > 0)) return null;
  const { exerciseName, targetSets, targetReps } = planned;
  const reason = wentWell({ eased, sets })
    ? `The easier session went well. Next time the normal one is back: ${targetSets} x ${targetReps}${planned.repUnit === 'seconds' ? ' s' : ''} ${exerciseName}. Stop if anything hurts.`
    : 'Not every set of the easier session was done, so the next one stays easy too.';
  return { direction: 'hold', exerciseName, targetSets, targetReps, reason };
};

export interface ProgressResult { schedule: IPlannedDay[]; adaptations: IDailyAdaptation[]; judged: number }

/**
 * Apply one day's log to the plan. Saving the same day again (a correction, one more set) first takes back what that day changed, so
 * a session is never counted twice. A session older than one that was already judged changes nothing. With `apply: false` (a plan
 * the person wrote themselves) the advice is given but their targets are left alone.
 */
export const progressFromSession = (
  plan: { schedule: IPlannedDay[]; dailyAdaptations: IDailyAdaptation[] },
  log: { date: string; exercises: Array<{ exerciseName: string; sets?: LoggedSet[]; eased?: EasedLoad }> },
  { apply, rule = null }: { apply: boolean; rule?: NoteRule | null }
): ProgressResult => {
  const schedule: IPlannedDay[] = plan.schedule.map((d) => ({ ...d, exercises: [...d.exercises] }));
  const kept: IDailyAdaptation[] = [];
  for (const entry of plan.dailyAdaptations) {
    if (entry.date === log.date && entry.auto) undoEntry(schedule, entry.auto);
    else kept.push(entry);
  }

  const weekday = (new Date(`${log.date}T00:00:00Z`).getUTCDay() + 6) % 7 + 1;
  const daysInOrder = [...schedule].sort((a, b) => Number(b.dayNumber === weekday) - Number(a.dayNumber === weekday));
  const fresh: IDailyAdaptation[] = [];
  const seen = new Set<string>();

  for (const logged of log.exercises) {
    const key = (logged.eased?.from ?? logged.exerciseName).trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const planned = daysInOrder.flatMap((d) => d.exercises).find((e) => same(e.exerciseName, key));
    const careful = !!planned && !!rule?.affects(planned) && !!logged.sets?.some((s) => s.completed);
    if (!planned || (!isBodyweight(planned) && !careful && !logged.eased)) continue;
    if (kept.some((e) => e.auto && e.date > log.date && (same(e.exerciseName ?? '', key) || same(e.auto.after.exerciseName, key)))) continue;
    // An eased session says nothing about the normal target
    let next = logged.eased ? afterEased(planned, logged.eased, logged.sets ?? []) : isBodyweight(planned) ? nextBodyweightTarget(planned, logged.sets ?? []) : null;
    if (careful) {
      const reason = carefulReason(planned.exerciseName, rule!.kind, isBodyweight(planned));
      next = next?.direction === 'down'
        ? { ...next, reason } // an easier target stays easier
        : { direction: 'hold', exerciseName: planned.exerciseName, targetSets: planned.targetSets, targetReps: planned.targetReps, reason };
    }
    if (!next) continue;

    const before: IAdaptationUndo['before'] = [];
    if (apply && next.direction !== 'hold') {
      for (const day of schedule) {
        // never two of the same movement on one day
        const clash = !same(next.exerciseName, key) && day.exercises.some((e) => same(e.exerciseName, next.exerciseName));
        day.exercises = day.exercises.map((e) => {
          if (clash || !same(e.exerciseName, key) || !isBodyweight(e)) return e;
          before.push({ dayNumber: day.dayNumber, exercise: e });
          return applyTo(e, next);
        });
      }
    }
    const unit = planned.repUnit === 'seconds' ? ' s' : '';
    fresh.push({
      date: log.date,
      type: next.direction === 'down' ? 'deload' : 'volume_adjustment',
      exerciseName: planned.exerciseName,
      oldValue: `${planned.targetSets} x ${planned.targetReps}${unit}`,
      newValue: `${next.targetSets} x ${next.targetReps}${unit}`,
      reason: next.reason,
      auto: { direction: next.direction, ...(careful ? { careful: rule!.kind } : {}), before, after: { exerciseName: next.exerciseName, targetSets: next.targetSets, targetReps: next.targetReps } },
    });
  }
  return { schedule, adaptations: [...fresh, ...kept].slice(0, 30), judged: fresh.length };
};
