import { todayForUser } from '../../utils/userTimezone';
import { addDaysTz } from '../../utils/dates';

import { exerciseScope } from '../search/search.query';
import {
  IUserWorkoutPlan,
  IPlannerPreferences,
  IPlannedDay,
  IPlannedExercise,
  IDailyAdaptation,
  DAY_NAMES,
  loadPlan,
  newPlan,
  savePlan,
  deletePlanRow,
} from '../workouts/plan.store';
import { prisma, isUniqueViolation } from '../../config/prisma';
import { toDoc, toDocs } from '../../utils/doc';
import { isValidId } from '../../utils/ids';
import { withWorkoutDayLock } from '../workouts/workout.lock';
import { computeVolumeKg } from '../workouts/workout.volume';
import { AppError } from '../../middleware/errorHandler';
import { PLAN_LIMITS, TOO_MANY_EXERCISES } from './planner.schema';

import { getUserInventory, recordWorkingWeight } from '../inventory/inventory.service';
import { COMPREHENSIVE_EXERCISE_CATALOG } from './engine/exerciseCatalog';
import { ExerciseCatalogItem } from './engine/movementModel';
import { buildEquipmentProfile, isExerciseCompatibleWithProfile } from './engine/inventoryEvaluator';
import { generateBalancedWeeklyPlan } from './engine/weeklyBalanceEngine';
import { resolveSwapLoad, applyCalibratedWeight } from './engine/swapCalibration';
import { evaluateSessionAdaptations, pickLogForDate } from './engine/adaptationEvaluator';
import { progressFromSession } from './engine/bodyweightAdaptation';
import { ruleFromNotes } from './engine/painRules';
import { easedLoad, openConcern, type ConcernLog } from './engine/easedSession';

export const DEFAULT_PREFERENCES: IPlannerPreferences = {
  daysPerWeek: 3,
  sessionDurationMinutes: 45,
  splitStyle: 'full_body',
  experienceLevel: 'beginner',
  targetFocus: 'general_fitness',
  preferredDays: ['Monday', 'Wednesday', 'Friday'],
};

/**
 * Synchronize canonical exercise catalog into the global rows of the exercises table
 */
let syncing: Promise<void> | null = null; // callers at the same time share one run, so no exercise is added twice
export const syncCatalogWithDb = (): Promise<void> => {
  syncing ??= writeCatalog().finally(() => { syncing = null; });
  return syncing;
};

const writeCatalog = async (): Promise<void> => {
  try {
    for (const item of COMPREHENSIVE_EXERCISE_CATALOG) {
            const fields: any = {
            name: item.name,
            targetMuscle: item.targetMuscle,
            secondaryMuscles: item.secondaryMuscles,
            equipment: item.equipment,
            difficulty: item.difficulty,
            instructions: item.instructions,
            videoUrl: item.videoUrl ?? null, // undefined would keep an old one
            formTips: item.formTips,
            movementPattern: item.movementPattern,
            movementSubtype: item.movementSubtype,
            mechanic: item.mechanic,
            laterality: item.laterality,
            axialLoading: item.axialLoading,
            stabilityDemand: item.stabilityDemand,
            fatigueCost: item.fatigueCost,
            recoveryDemandHours: item.recoveryDemandHours,
            isTimeBased: item.isTimeBased,
            defaultTimeSeconds: item.defaultTimeSeconds,
            benchRequired: item.benchRequired,
            pullupBarRequired: item.pullupBarRequired,
            pushupHandlesCompatible: item.pushupHandlesCompatible,
            progressionMethod: item.progressionMethod,
            regressions: item.regressions,
                        progressions: item.progressions,
      };
      const existing = await prisma.exercise.findFirst({ where: { name: item.name, userId: null }, select: { id: true } });
      if (existing) await prisma.exercise.update({ where: { id: existing.id }, data: fields });
      else await prisma.exercise.create({ data: fields });
    }
  } catch (err) {
    console.error('[Planner Service] Error syncing catalog to DB:', err);
  }
};

/**
 * Get or create initial workout plan for the user
 */
export const getUserPlan = async (userId: string): Promise<IUserWorkoutPlan> => {
  const existing = await loadPlan(userId);
  if (existing) {
    return existing;
  }
  try {
    return await configurePlan(userId, DEFAULT_PREFERENCES);
  } catch (err: any) {
        if (isUniqueViolation(err)) {
      const plan = await loadPlan(userId);
      if (plan) return plan;
    }
    throw err;
  }
};

/**
 * Strict equipment and biomechanics compatibility evaluator.
 * Evaluates exercise requirements against user's physical inventory arsenal.
 */
export const isExerciseCompatibleWithInventory = (
  ex: { name: string; equipment: string; benchRequired?: boolean; pullupBarRequired?: boolean },
  equipmentList: any[]
): boolean => {
  const profile = buildEquipmentProfile(equipmentList);

  // Look up in catalog for full metadata
  const catalogItem = COMPREHENSIVE_EXERCISE_CATALOG.find(
    c => c.name.toLowerCase() === ex.name.toLowerCase()
  );

  if (catalogItem) {
    return isExerciseCompatibleWithProfile(catalogItem, profile);
  }

  // Fallback heuristic evaluation
  const exItem: ExerciseCatalogItem = {
    name: ex.name,
    targetMuscle: 'chest',
    secondaryMuscles: [],
    equipment: ex.equipment as any,
    movementPattern: 'horizontal_push',
    movementSubtype: 'general',
    mechanic: 'compound',
    laterality: 'bilateral',
    axialLoading: 'none',
    stabilityDemand: 'moderate',
    fatigueCost: 2,
    recoveryDemandHours: 36,
    difficulty: 'beginner',
    defaultRepRange: { min: 8, max: 12 },
    defaultRestSeconds: 60,
    isTimeBased: false,
    progressionMethod: 'double_progression',
    benchRequired: ex.benchRequired || [
      'bench press', 'incline dumbbell press', 'decline barbell bench press',
      'dumbbell pullover', 'incline dumbbell curl', 'close-grip barbell bench press',
      'bench dips', 'barbell hip thrust', 'skull crusher', 'preacher curl'
    ].some(kw => ex.name.toLowerCase().includes(kw)),
    pullupBarRequired: ex.pullupBarRequired || ['pull-up', 'chin-up', 'hanging leg'].some(kw => ex.name.toLowerCase().includes(kw)),
    pushupHandlesCompatible: ex.name.toLowerCase().includes('deficit push-up'),
    instructions: '',
    formTips: [],
  };

  return isExerciseCompatibleWithProfile(exItem, profile);
};

/**
 * Configure / regenerate a personalized workout plan calibrated to user profile & inventory
 */
export const configurePlan = async (
  userId: string,
  requested: IPlannerPreferences
): Promise<IUserWorkoutPlan> => {
  // Fields left out fall back to the defaults, and an answer about strength given earlier is not forgotten
  const earlier = (await loadPlan(userId))?.preferences;
  const known = Object.fromEntries((['maxPushups', 'maxPullups'] as const).filter((k) => typeof earlier?.[k] === 'number').map((k) => [k, earlier![k]]));
  const { preferredDays: _defaultDays, ...defaults } = DEFAULT_PREFERENCES;
  const preferences: IPlannerPreferences = { ...defaults, ...known, ...requested };
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { currentWeightKg: true } });
  const inventory = await getUserInventory(userId);

  // Synchronize DB exercise items with rich catalog
  await syncCatalogWithDb();

  const userWeight = user?.currentWeightKg || 70;
  const knownWorkingWeights = (inventory?.workingWeights || []).map(w => ({
    exerciseName: w.exerciseName,
    currentWeightKg: w.currentWeightKg,
  }));

  // Generate holistic, biomechanically balanced weekly plan
  const { schedule, qualityScore, balanceMetrics } = generateBalancedWeeklyPlan(
    preferences,
    inventory?.equipment || [],
    userWeight,
    knownWorkingWeights,
    preferences.maxPullups ?? 0,
    // Nobody was asked yet: a beginner starts with the easier version, the plan goes up by itself when it is too easy
    preferences.maxPushups ?? (preferences.experienceLevel === 'beginner' ? 3 : 10)
  );

  // Attach database exercise IDs where matches exist
  const dbExercises = await prisma.exercise.findMany({ where: { userId: null }, select: { id: true, name: true } });
  const dbMap = new Map(dbExercises.map(e => [e.name.toLowerCase().trim(), e]));

  for (const day of schedule) {
    for (const planEx of day.exercises) {
      const match = dbMap.get(planEx.exerciseName.toLowerCase().trim());
      if (match) {
        planEx.exerciseId = match.id;
      }
    }
  }

    let plan = await loadPlan(userId);
  if (!plan) {
    try {
      plan = newPlan({
        userId,
        preferences,
        schedule,
        dailyAdaptations: [
          {
            date: await todayForUser(userId),
            reason: `Generated ${preferences.splitStyle.replace('_', ' ').toUpperCase()} split (Quality Score: ${qualityScore.overallScore}/100). Balanced push/pull (${balanceMetrics.pushPullRatio}) and squat/hinge (${balanceMetrics.squatHingeRatio}). Strict inventory matched.`,
            type: 'streak_milestone',
            exerciseName: 'Program Initialized',
          },
        ],
        adherenceRate: 100,
                lastEvaluatedDate: await todayForUser(userId),
      });
      return await savePlan(plan);
    } catch (err: any) {
      if (isUniqueViolation(err)) {
        plan = await loadPlan(userId);
      } else {
        throw err;
      }
    }
  }

  if (plan) {
    plan.preferences = preferences;
    plan.schedule = schedule;
    plan.isCustomPlan = false;
    plan.programName = `${preferences.splitStyle.replace('_', ' ').toUpperCase()} Balanced Split`;
    plan.dailyAdaptations.unshift({
      date: await todayForUser(userId),
      reason: `Program synthesized: Quality Score ${qualityScore.overallScore}/100. Push/Pull ratio: ${balanceMetrics.pushPullRatio}, Squat/Hinge ratio: ${balanceMetrics.squatHingeRatio}. ${qualityScore.strengths.slice(0, 2).join(' ')}`,
            type: 'volume_adjustment',
      exerciseName: 'Preferences Updated',
    });
    return await savePlan(plan);
  }

  return plan!;
};

/**
 * Daily adaptation engine: analyzes logged workout performance and adapts weights, volume, and rest
 */
export const adaptPlanDaily = async (
  userId: string,
  targetDate?: string,
  force?: boolean
): Promise<IUserWorkoutPlan> => {
  const plan = await getUserPlan(userId);
  const evalDate = targetDate || await todayForUser(userId);

  // If already evaluated today and force not specified, return current plan
  if (!force && plan.lastEvaluatedDate === evalDate && plan.dailyAdaptations.length > 1) {
    return plan;
  }

  const inventory = await getUserInventory(userId);
  const profile = buildEquipmentProfile(inventory?.equipment || []);

  // Use the log for the requested date only (not the newest log overall).
  const logForDate = pickLogForDate(toDocs(await prisma.workoutLog.findMany({ where: { userId, date: evalDate } })), evalDate);
  if (!logForDate) {
    // Nothing to evaluate yet: do not mark the date as evaluated, so a log added later is still picked up
    return plan;
  }

  const progress = await progressPlan(plan, logForDate);
  const adaptations: IDailyAdaptation[] = [];
  const rule = ruleFromNotes(logForDate.notes);

  for (const item of evaluateSessionAdaptations(plan.schedule, (logForDate.exercises as any[]).filter((e) => !e.eased), profile)) {
    const { exerciseName, matchedPlanEx, recommendation, avgLoggedRpe } = item;
    if (matchedPlanEx.equipment === 'bodyweight') continue; // judged by progressFromSession above
    if (rule?.affects(matchedPlanEx) && recommendation.type !== 'deload') continue; // the note mentions pain there

    if (recommendation.type === 'weight_increase' || recommendation.type === 'volume_adjustment' || recommendation.type === 'deload') {
      // Capture the prescription before it is overwritten below (matchedPlanEx is part of the schedule)
      const oldValue = `${matchedPlanEx.suggestedWeightKg} kg × ${matchedPlanEx.targetReps} reps`;

      // Update planned exercise across schedule
      for (const day of plan.schedule) {
        for (const ex of day.exercises) {
          if (ex.exerciseName.trim().toLowerCase() === exerciseName.trim().toLowerCase()) {
            ex.suggestedWeightKg = recommendation.newWeightKg;
            ex.targetReps = recommendation.newTargetReps;
          }
        }
      }

      // Record working weight into UserInventory, with the RPE the user actually logged (if any)
      if (recommendation.newWeightKg > 0) {
        await recordWorkingWeight(userId, {
          exerciseName,
          currentWeightKg: recommendation.newWeightKg,
          date: evalDate,
          rpe: avgLoggedRpe,
        });
      }

      adaptations.push({
        date: evalDate,
        type: recommendation.type === 'weight_increase' ? 'weight_increase' : recommendation.type === 'deload' ? 'deload' : 'volume_adjustment',
        exerciseName,
        oldValue,
        newValue: `${recommendation.newWeightKg} kg × ${recommendation.newTargetReps} reps`,
        reason: recommendation.reason,
      });
    }
  }

  if (adaptations.length === 0 && progress.judged === 0) {
    adaptations.push({
      date: evalDate,
      type: 'volume_adjustment',
      reason: `Consistent session execution recorded for ${evalDate}. Training loads maintained within double progression window.`,
    });
  }

  plan.dailyAdaptations.unshift(...adaptations);
  if (plan.dailyAdaptations.length > 30) {
    plan.dailyAdaptations = plan.dailyAdaptations.slice(0, 30);
  }

  plan.lastEvaluatedDate = evalDate;
  try {
    return await savePlan(plan);
  } catch (err: any) {
    if (err?.statusCode !== 409) throw err;
    return (await loadPlan(userId)) ?? plan; // a parallel request already saved a newer plan: that one wins
  }
};

/** Let one day's log move the bodyweight targets of `plan` (changed in place; the caller saves it). */
const progressPlan = async (plan: IUserWorkoutPlan, log: { date: string; exercises: any; notes?: string | null }): Promise<{ judged: number }> => {
  const result = progressFromSession(plan, { date: log.date, exercises: Array.isArray(log.exercises) ? log.exercises : [] }, { apply: !plan.isCustomPlan, rule: ruleFromNotes(log.notes) });
  const missingIds = result.schedule.flatMap((d) => d.exercises).filter((e) => !e.exerciseId);
  if (result.judged && missingIds.length) {
    const rows = await prisma.exercise.findMany({ where: { userId: null, name: { in: missingIds.map((e) => e.exerciseName) } }, select: { id: true, name: true } });
    for (const ex of missingIds) ex.exerciseId = rows.find((r) => r.name === ex.exerciseName)?.id;
  }
  plan.schedule = result.schedule;
  plan.dailyAdaptations = result.adaptations;
  return { judged: result.judged };
};

/** After a workout is saved: adjust the plan's next targets. Someone without a plan gets none made for them here. */
export const progressPlanFromWorkout = async (userId: string, log: { date: string; exercises: any; notes?: string | null }): Promise<void> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const plan = await loadPlan(userId);
    if (!plan) return;
    const hadEntries = plan.dailyAdaptations.some((a) => a.auto && a.date === log.date);
    const { judged } = await progressPlan(plan, log);
    if (!judged && !hadEntries) return;
    try {
      await savePlan(plan);
      return;
    } catch (err: any) {
      if (err?.statusCode !== 409) throw err; // changed by another request in between: once more on the new version
    }
  }
};

/**
 * Activate a planned day into the user's WorkoutLog for the specified date
 */
export const activatePlannedDay = async (
  userId: string,
  dayNumber: number,
  targetDate?: string,
  options?: { force?: boolean }
): Promise<any> => {
  const plan = await getUserPlan(userId);
  const plannedDay = plan.schedule.find(d => d.dayNumber === dayNumber);

  if (!plannedDay) {
    throw new AppError(404, 'NOT_FOUND', `Planned day ${dayNumber} not found in user workout plan`);
  }

  if (plannedDay.isRestDay) {
    throw new AppError(400, 'REST_DAY', `Day ${dayNumber} is configured as a rest day. Select a training day to activate.`);
  }

  const workoutDate = targetDate || await todayForUser(userId);

  // After a note about pain or illness the exercises it is about are loaded easier, until a later session went well
  const recent = (await prisma.workoutLog.findMany({
    where: { userId, date: { lt: workoutDate, gte: addDaysTz(workoutDate, -60) } }, orderBy: [{ date: 'asc' }, { createdAt: 'asc' }], select: { exercises: true, notes: true },
  })) as unknown as ConcernLog[];
  const concerns = plannedDay.exercises.map((ex) => openConcern(ex, recent));
  const dumbbellsKg = concerns.some(Boolean) ? buildEquipmentProfile((await getUserInventory(userId))?.equipment || []).availableDumbbellWeightsKg : [];

  const exercises = plannedDay.exercises.map((planned, index) => {
    const concern = concerns[index];
    const easier = concern ? easedLoad(planned, concern, plannedDay.exercises, dumbbellsKg) : null;
    const ex = easier?.exercise ?? planned;
    const sets = [];
    for (let i = 1; i <= ex.targetSets; i++) {
      sets.push({
        setNumber: i,
        // Unknown load: weight 0 flagged, so the tracker does not pretend a prescribed load
        weightKg: ex.needsCalibration ? 0 : ex.suggestedWeightKg || 0,
        reps: ex.targetReps || 10,
        completed: false,
        ...(ex.needsCalibration ? { needsCalibration: true } : {}),
      });
    }
    return {
      exerciseId: ex.exerciseId || undefined,
      exerciseName: ex.exerciseName,
      targetMuscle: ex.targetMuscle,
      ...(ex.repUnit === 'seconds' ? { repUnit: 'seconds' as const } : {}),
      ...(easier ? { eased: easier.eased } : {}),
      sets,
    };
  });

  return withWorkoutDayLock(userId, workoutDate, async (tx): Promise<any> => {
    const existingWorkout = await tx.workoutLog.findFirst({ where: { userId, date: workoutDate }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    if (existingWorkout) {
      const hasCompletedSets = (existingWorkout.exercises as any[]).some((ex) => (ex.sets ?? []).some((s: any) => s.completed));
      if (hasCompletedSets && !options?.force) {
        throw new AppError(
          409,
          'WORKOUT_HAS_COMPLETED_SETS',
          `A workout for ${workoutDate} already has completed sets. Activating this day would erase them; pass force=true to replace it.`
        );
      }
      return toDoc(
        await tx.workoutLog.update({
          where: { id: existingWorkout.id },
          data: {
            splitName: plannedDay.title,
            muscleGroups: plannedDay.targetMuscles,
            exercises: exercises as any,
            totalVolumeKg: computeVolumeKg(exercises),
            durationMinutes: plannedDay.estimatedDurationMinutes,
            notes: `Activated from Adaptive Planner (Day ${dayNumber} - ${plannedDay.title})`,
          },
        })
      );
    } else {
      return toDoc(
        await tx.workoutLog.create({
          data: {
            userId,
            date: workoutDate,
            splitName: plannedDay.title,
            muscleGroups: plannedDay.targetMuscles,
            exercises: exercises as any,
            durationMinutes: plannedDay.estimatedDurationMinutes,
            notes: `Activated from Adaptive Planner (Day ${dayNumber} - ${plannedDay.title})`,
            totalVolumeKg: 0,
          },
        })
      );
    }
  });
};

/**
 * Swap a single planned exercise in the user's schedule with an alternative compatible exercise
 */
export const swapPlannedExercise = async (
  userId: string,
  dayNumber: number,
  exerciseIndex: number,
  newExerciseId: string
): Promise<IUserWorkoutPlan> => {
  const plan = await getUserPlan(userId);
  const day = plan.schedule.find(d => d.dayNumber === dayNumber);
  if (!day) {
    throw new AppError(404, 'NOT_FOUND', `Planned day ${dayNumber} not found`);
  }
  if (!day.exercises[exerciseIndex]) {
    throw new AppError(404, 'NOT_FOUND', `Exercise index ${exerciseIndex} not found in day ${dayNumber}`);
  }

  // Only the global catalog or the caller's own custom exercises: another user's custom exercise id must not work
    const newEx: any = isValidId(newExerciseId)
    ? await prisma.exercise.findFirst({ where: { AND: [{ id: newExerciseId }, exerciseScope(userId)] } })
    : null;
  if (!newEx) {
    throw new AppError(404, 'NOT_FOUND', 'Selected exercise not found');
  }

  const inventory = await getUserInventory(userId);
  const isCompatible = isExerciseCompatibleWithInventory(newEx, inventory.equipment);
  if (!isCompatible) {
    throw new AppError(400, 'MISSING_EQUIPMENT', `Exercise "${newEx.name}" requires equipment not found in your inventory.`);
  }

  const oldExName = day.exercises[exerciseIndex].exerciseName;
  const currentSets = day.exercises[exerciseIndex].targetSets || 3;
  const old = day.exercises[exerciseIndex];
  const currentReps = newEx.isTimeBased ? (newEx.defaultTimeSeconds || 30) : (old.repUnit === 'seconds' ? 10 : old.targetReps || 10);
  const currentRest = newEx.isTimeBased ? 45 : (day.exercises[exerciseIndex].restSeconds || 60);

  const loggedWw = inventory.workingWeights?.find(
    ww => ww.exerciseName.trim().toLowerCase() === newEx.name.trim().toLowerCase()
  );

  const load = resolveSwapLoad(newEx.equipment, loggedWw?.currentWeightKg);

  day.exercises[exerciseIndex] = {
    exerciseId: newEx.id as string,
    exerciseName: newEx.name,
    targetMuscle: newEx.targetMuscle,
    equipment: newEx.equipment,
    targetSets: currentSets,
    targetReps: currentReps,
    repUnit: newEx.isTimeBased ? 'seconds' : 'reps',
    suggestedWeightKg: load.suggestedWeightKg,
    needsCalibration: load.needsCalibration,
    restSeconds: currentRest,
    videoUrl: newEx.videoUrl || undefined, // never the video of another movement
    formTips: newEx.formTips && newEx.formTips.length > 0 ? newEx.formTips : [
      'Maintain neutral spine and braced core throughout.',
      'Control the eccentric phase for 2-3 seconds.',
      'Breathe out during the concentric effort.'
    ],
    notes: load.needsCalibration
      ? `Swapped from ${oldExName}. Enter a starting weight to calibrate this exercise.`
      : `Swapped from ${oldExName}.`
  };

  plan.dailyAdaptations.unshift({
    date: await todayForUser(userId),
    reason: `Swapped movement: replaced "${oldExName}" with "${newEx.name}" on Day ${dayNumber}.`,
    type: 'exercise_swap',
        exerciseName: newEx.name
  });

  return await savePlan(plan);
};

export const saveCustomPlan = async (
  userId: string,
  data: {
    programName?: string;
    daysPerWeek?: number;
    schedule: IPlannedDay[];
  }
) => {
    let plan = await loadPlan(userId);
  if (!plan) {
    plan = newPlan({
      userId,
      programName: data.programName || 'Custom Split',
      isCustomPlan: true,
      preferences: {
        daysPerWeek: data.daysPerWeek || data.schedule.filter(d => !d.isRestDay).length || 3,
        sessionDurationMinutes: 45,
        splitStyle: 'full_body',
        experienceLevel: 'beginner',
        targetFocus: 'general_fitness',
      },
      schedule: data.schedule,
      dailyAdaptations: [{
        date: await todayForUser(userId),
        reason: `Created routine: "${data.programName || 'Custom Program'}"`,
        type: 'volume_adjustment',
      }],
      adherenceRate: 100,
    });
  } else {
    plan.programName = data.programName || plan.programName || 'Custom Split';
    plan.isCustomPlan = true;
    plan.schedule = data.schedule;
    if (data.daysPerWeek) {
      plan.preferences.daysPerWeek = data.daysPerWeek;
    } else {
      plan.preferences.daysPerWeek = data.schedule.filter(d => !d.isRestDay).length;
    }
    plan.dailyAdaptations.unshift({
      date: await todayForUser(userId),
      reason: `Updated routine: "${data.programName || 'Custom Program'}"`,
      type: 'volume_adjustment',
        });
  }
  return await savePlan(plan);
};

export const addExerciseToDay = async (
  userId: string,
  dayNumber: number,
  exercise: IPlannedExercise
) => {
    const plan = await loadPlan(userId);
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'No workout plan found to update');

  const day = plan.schedule.find(d => d.dayNumber === dayNumber);
  if (!day) throw new AppError(404, 'NOT_FOUND', `Day ${dayNumber} not found in schedule`);

  if (day.exercises.length >= PLAN_LIMITS.exercisesPerDay) throw new AppError(400, 'VALIDATION_ERROR', TOO_MANY_EXERCISES);
  day.exercises.push(exercise);
  day.isRestDay = false;

  plan.dailyAdaptations.unshift({
    date: await todayForUser(userId),
    reason: `Added "${exercise.exerciseName}" to Day ${dayNumber}`,
    type: 'exercise_swap',
        exerciseName: exercise.exerciseName,
  });

  return await savePlan(plan);
};

export const removeExerciseFromDay = async (
  userId: string,
  dayNumber: number,
  exerciseIndex: number
) => {
    const plan = await loadPlan(userId);
  if (!plan) throw new AppError(404, 'NOT_FOUND', 'No workout plan found to update');

  const day = plan.schedule.find(d => d.dayNumber === dayNumber);
  if (!day) throw new AppError(404, 'NOT_FOUND', `Day ${dayNumber} not found in schedule`);

  if (exerciseIndex < 0 || exerciseIndex >= day.exercises.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid exercise index');
  }

  const removedName = day.exercises[exerciseIndex].exerciseName;
  day.exercises.splice(exerciseIndex, 1);

  if (day.exercises.length === 0) {
    day.isRestDay = true;
    day.title = 'Rest & Recovery';
  }

  plan.dailyAdaptations.unshift({
    date: await todayForUser(userId),
    reason: `Removed "${removedName}" from Day ${dayNumber}`,
    type: 'exercise_swap',
        exerciseName: removedName,
  });

  return await savePlan(plan);
};

export const deleteUserPlan = async (userId: string): Promise<IUserWorkoutPlan> => {
  await deletePlanRow(userId);

  const todayStr = await todayForUser(userId);
  const todayLog = await prisma.workoutLog.findFirst({ where: { userId, date: todayStr }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  if (todayLog && (todayLog.exercises as any[]).every((e) => (e.sets ?? []).every((s: any) => !s.completed))) {
    await prisma.workoutLog.deleteMany({ where: { id: todayLog.id } });
  }

  const emptyPlan = newPlan({
    userId,
    programName: 'No Active Routine',
    isCustomPlan: true,
    preferences: DEFAULT_PREFERENCES,
    schedule: DAY_NAMES.map((name, idx) => ({
      dayNumber: idx + 1,
      dayName: name,
      isRestDay: true,
      title: 'Rest & Recovery',
      focus: 'Recovery',
      targetMuscles: [],
      estimatedDurationMinutes: 0,
      exercises: [],
    })),
    dailyAdaptations: [],
    adherenceRate: 100,
  });

    return await savePlan(emptyPlan);
};

/**
 * Once a working weight is recorded (via workout logging or the inventory editor), planned exercises that
 * were waiting for calibration take that weight as their prescribed load.
 */
export const applyWorkingWeightToPlan = async (
  userId: string,
  exerciseName: string,
  weightKg: number
): Promise<void> => {
    const plan = await loadPlan(userId);
  if (!plan) return;
  if (!applyCalibratedWeight(plan.schedule, exerciseName, weightKg)) return;
  try {
    await savePlan(plan);
  } catch (err: any) {
    if (err?.statusCode !== 409) throw err;
    const fresh = await loadPlan(userId); // someone else saved in between: reapply once on their version
    if (fresh && applyCalibratedWeight(fresh.schedule, exerciseName, weightKg)) await savePlan(fresh);
  }
};
