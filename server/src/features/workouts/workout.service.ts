import { recordActivity } from '../gamification/gamification.service';
import { isPerformedWorkout } from '../reports/aggregate';
import { applyWorkingWeightToPlan, progressPlanFromWorkout } from '../planner/planner.service';
import { todayInTz, weekdayOfDate } from '../../utils/dates';
import { getUserTimezone } from '../../utils/userTimezone';
import { prisma } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { deleteOwned } from '../../utils/ownedOps';
import { loadPlan } from './plan.store';
import { AppError } from '../../middleware/errorHandler';
import { withWorkoutDayLock } from './workout.lock';
import { computeVolumeKg } from './workout.volume';
import { ruleFromNotes } from '../planner/engine/painRules';
import * as inventoryService from '../inventory/inventory.service';

const DEFAULT_SPLITS = [
  { dayIndex: 1, splitName: 'Push Day', muscles: ['chest', 'shoulders', 'triceps'] },
  { dayIndex: 2, splitName: 'Pull Day', muscles: ['back', 'biceps', 'rear delts'] },
  { dayIndex: 3, splitName: 'Legs & Core', muscles: ['quads', 'hamstrings', 'calves', 'abs'] },
  { dayIndex: 4, splitName: 'Upper Focus & Arms', muscles: ['arms', 'chest', 'back'] },
  { dayIndex: 5, splitName: 'Push & Core', muscles: ['chest', 'shoulders', 'core'] },
  { dayIndex: 6, splitName: 'Pull & Legs', muscles: ['back', 'legs'] },
  { dayIndex: 0, splitName: 'Active Recovery / Rest', muscles: [] } // Sunday
];

/** What the plan says for `date` (default: the user's today) and the day after it. */
export const getSchedule = async (userId?: string, date?: string) => {
  // Weekday of the user's current calendar day in their timezone (see docs/timezone.md).
  const tz = userId ? await getUserTimezone(userId) : undefined;
  const jsDay = weekdayOfDate(date ?? todayInTz(tz)); // 0-6
  const tomorrowDay = (todayDay: number) => (todayDay + 1) % 7;

  // If user has a workout plan configured, align to their plan
  if (userId) {
    try {
      const plan = await loadPlan(userId);
      if (plan && plan.schedule && plan.schedule.length > 0) {
        const currentDayNumber = jsDay === 0 ? 7 : jsDay;
        const nextDayNumber = currentDayNumber === 7 ? 1 : currentDayNumber + 1;

        const todayDay = plan.schedule.find((d: any) => d.dayNumber === currentDayNumber);
        const tomorrowDay = plan.schedule.find((d: any) => d.dayNumber === nextDayNumber);

        if (todayDay && tomorrowDay) {
          const todayHasExercises = !todayDay.isRestDay && todayDay.exercises && todayDay.exercises.length > 0;
          const tomorrowHasExercises = !tomorrowDay.isRestDay && tomorrowDay.exercises && tomorrowDay.exercises.length > 0;

          return {
            today: {
              dayNumber: todayDay.dayNumber,
              splitName: todayHasExercises ? todayDay.title : 'Rest & Recovery',
              targetMuscles: todayHasExercises ? (todayDay.targetMuscles || []) : [],
              status: todayHasExercises ? 'active' : 'rest',
              isRestDay: !todayHasExercises,
              exercisesCount: todayDay.exercises?.length || 0,
            },
            tomorrow: {
              dayNumber: tomorrowDay.dayNumber,
              splitName: tomorrowHasExercises ? tomorrowDay.title : 'Rest & Recovery',
              targetMuscles: tomorrowHasExercises ? (tomorrowDay.targetMuscles || []) : [],
              status: tomorrowHasExercises ? 'upcoming' : 'rest',
              isRestDay: !tomorrowHasExercises,
              exercisesCount: tomorrowDay.exercises?.length || 0,
            }
          };
        }
      }
    } catch (e) {
      // Fallback
    }

    return {
      today: {
        dayNumber: jsDay === 0 ? 7 : jsDay,
        splitName: 'Rest & Recovery',
        targetMuscles: [],
        status: 'rest',
        isRestDay: true,
        exercisesCount: 0,
      },
      tomorrow: {
        dayNumber: tomorrowDay(jsDay) === 0 ? 7 : tomorrowDay(jsDay),
        splitName: 'Rest & Recovery',
        targetMuscles: [],
        status: 'rest',
        isRestDay: true,
        exercisesCount: 0,
      }
    };
  }

  const todaySplit = DEFAULT_SPLITS.find(s => s.dayIndex === jsDay) || DEFAULT_SPLITS[0];
  const tomorrowSplit = DEFAULT_SPLITS.find(s => s.dayIndex === tomorrowDay(jsDay)) || DEFAULT_SPLITS[1];

  return {
    today: {
      dayNumber: jsDay === 0 ? 7 : jsDay,
      splitName: todaySplit.splitName,
      targetMuscles: todaySplit.muscles,
      status: todaySplit.muscles.length > 0 ? 'active' : 'rest',
      isRestDay: todaySplit.muscles.length === 0,
      exercisesCount: 0,
    },
    tomorrow: {
      dayNumber: tomorrowDay(jsDay) === 0 ? 7 : tomorrowDay(jsDay),
      splitName: tomorrowSplit.splitName,
      targetMuscles: tomorrowSplit.muscles,
      status: tomorrowSplit.muscles.length > 0 ? 'upcoming' : 'rest',
      isRestDay: tomorrowSplit.muscles.length === 0,
      exercisesCount: 0,
    }
  };
};

// There is no unique (user, date): without an order PostgreSQL may return a different row after an update
const OLDEST_FIRST = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

export const getWorkouts = async (userId: string, date?: string) => {
  if (!date) {
        return toDocs(await prisma.workoutLog.findMany({ where: { userId }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 10 }));
  }
  return toDoc(await prisma.workoutLog.findFirst({ where: { date: String(date), userId }, orderBy: OLDEST_FIRST }));
};

const comparable = (exercises: unknown) =>
  JSON.stringify((Array.isArray(exercises) ? exercises : []).map((e: any) => [e.exerciseName, (e.sets ?? []).map((x: any) => [x.weightKg ?? 0, x.reps ?? 0, x.rpe ?? null, !!x.completed])]));
const sameExercises = (a: unknown, b: unknown) => comparable(a) === comparable(b);

export const createOrUpdateWorkout = async (data: any) => {
    let savedWorkout: any;
  // A set that does not say otherwise is a completed set (the old subdocument default)
  const exercises = (Array.isArray(data.exercises) ? data.exercises : []).map((ex: any) =>
    ex && Array.isArray(ex.sets) ? { ...ex, sets: ex.sets.map((s: any) => (s ? { ...s, completed: s.completed ?? true } : s)) } : ex
  );
  const totalVolumeKg = computeVolumeKg(exercises);
  savedWorkout = await withWorkoutDayLock(data.userId, String(data.date), async (tx) => {
    const workout = await tx.workoutLog.findFirst({ where: { date: String(data.date), userId: data.userId }, orderBy: OLDEST_FIRST });
    if (data.baseUpdatedAt !== undefined) {
      const seen = data.baseUpdatedAt === null ? null : new Date(data.baseUpdatedAt).getTime();
      const changedSince = (workout?.updatedAt.getTime() ?? null) !== seen;
      if (workout && changedSince) {
        if (sameExercises(workout.exercises, exercises)) return toDoc(workout); // the same save sent twice
        throw new AppError(409, 'WORKOUT_CHANGED', 'This workout was changed somewhere else (another tab or device) after you opened it, so nothing was overwritten. Load the newer version, then add your sets again.');
      }
    }
    if (workout) {
      return toDoc(
        await tx.workoutLog.update({
          where: { id: workout.id },
          data: {
            splitName: data.splitName ?? workout.splitName,
            muscleGroups: data.muscleGroups || workout.muscleGroups,
            exercises,
            totalVolumeKg,
            durationMinutes: data.durationMinutes ?? null,
            notes: data.notes ?? null,
          },
        })
      );
    }
    return toDoc(
      await tx.workoutLog.create({
        data: {
          date: String(data.date),
          userId: data.userId,
          ...(data.splitName ? { splitName: data.splitName } : {}),
          muscleGroups: data.muscleGroups || [],
          exercises,
          totalVolumeKg,
          durationMinutes: data.durationMinutes,
          notes: data.notes,
        },
      })
    );
  });

  // XP only for a performed workout (>= 1 completed set); a planned-but-not-performed log earns nothing
  if (savedWorkout && isPerformedWorkout(savedWorkout as any)) {
    recordActivity(data.userId, 'workout', String(data.date), savedWorkout._id);
  }

  // Bodyweight targets follow what was really done. A problem here must not fail the save itself.
  try {
    await progressPlanFromWorkout(data.userId, { date: String(data.date), exercises, notes: savedWorkout?.notes });
  } catch (err) {
    console.error('[Planner] Could not adjust the plan after a workout', err);
  }

  // Synchronize completed exercise weights to user inventory
  if (data.userId) {
    const rule = ruleFromNotes(savedWorkout?.notes);
    for (const ex of exercises) {
      if (ex.eased) continue; // a lighter weight taken on purpose is not the working weight
      if (Array.isArray(ex.sets) && ex.sets.length > 0) {
        const completedSetsWithWeight = ex.sets.filter((s: any) => s.completed && typeof s.weightKg === 'number' && s.weightKg > 0 && Number(s.reps ?? 1) > 0);
        if (completedSetsWithWeight.length > 0) {
          const bestSet = completedSetsWithWeight.reduce((prev: any, curr: any) => (curr.weightKg > prev.weightKg ? curr : prev), completedSetsWithWeight[0]);
          const loggedName = ex.exerciseName || ex.name || 'Exercise';
          if (rule?.affects({ exerciseName: loggedName, equipment: ex.equipment })) continue; // a weight that hurt is not the weight to suggest next time
          // Awaited with errors logged: a failed sync must not be silent, nor fail the workout save itself
          try {
            await inventoryService.recordWorkingWeight(data.userId, {
              exerciseName: loggedName,
              exerciseId: ex.exerciseId,
              currentWeightKg: bestSet.weightKg,
              targetReps: bestSet.reps || 10,
              date: data.date,
              rpe: bestSet.rpe
            });
            await applyWorkingWeightToPlan(data.userId, loggedName, bestSet.weightKg);
          } catch (err) {
            console.error('[InventorySync] Error syncing working weight for', loggedName, err);
          }
        }
      }
    }
  }

  return savedWorkout;
};

export const deleteWorkout = async (id: string, userId: string) => {
  const deleted: any = await deleteOwned(prisma.workoutLog, { id, userId });
  if (deleted?.date) {
    // What this session changed in the plan goes back with it
    await progressPlanFromWorkout(userId, { date: deleted.date, exercises: [] }).catch((err) => console.error('[Planner] Could not adjust the plan after a deletion', err));
  }
  return deleted;
};
