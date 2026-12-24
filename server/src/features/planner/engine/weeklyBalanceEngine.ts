import {
  IPlannedDay,
  IPlannedExercise,
  IPlannerPreferences,
  IConditioningProtocolData
} from '../../workouts/plan.store';
import {
  COMPREHENSIVE_EXERCISE_CATALOG
} from './exerciseCatalog';
import {
  ExerciseCatalogItem,
  PlanQualityScore,
  WeeklyBalanceMetrics,
  ExperienceLevel,
  TargetFocus,
  SplitStyle,
  DurationPolicy,
  ExerciseDecisionExplanation
} from './movementModel';
import {
  buildEquipmentProfile,
  isExerciseCompatibleWithProfile,
  UserEquipmentProfile
} from './inventoryEvaluator';
import {
  getSessionBlueprintsForSplit,
  validateSessionIntentFulfillment
} from './sessionIntentValidator';
import { scoreExerciseCandidate } from './redundancyDetector';
import { calibrateSetsToTimeBudget, calculateSessionDuration } from './timeBudgetEngine';
import { buildConditioningStructure, formatConditioningExercise } from './conditioningEngine';
import { scorePlanQuality } from './plannerQualityScorer';
import { calibratePullupPrescription, calibratePushupPrescription } from './bodyweightProgressionEngine';
import { explainExerciseDecision } from './plannerExplainability';

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The weekdays to train on: the preferred ones when they fit the number of days, otherwise an even spread over the week. */
export const chooseWorkoutDays = (daysCount: number, preferredDays?: string[]): number[] => {
  const wanted = [...new Set((preferredDays ?? []).map((d) => DAY_NAMES.indexOf(d)))].filter((i) => i >= 0).sort((a, b) => a - b);
  return wanted.length === daysCount ? wanted : getWorkoutDayIndices(daysCount);
};

export const getWorkoutDayIndices = (daysCount: number): number[] => {
  switch (daysCount) {
    case 1:
      return [0]; // Monday
    case 2:
      return [0, 3]; // Monday, Thursday
    case 3:
      return [0, 2, 4]; // Monday, Wednesday, Friday
    case 4:
      return [0, 1, 3, 4]; // Monday, Tuesday, Thursday, Friday
    case 5:
      return [0, 1, 2, 4, 5]; // Monday, Tuesday, Wednesday, Friday, Saturday (Rest: Thu, Sun)
    case 6:
      return [0, 1, 2, 3, 4, 5]; // Monday - Saturday (Rest: Sun)
    case 7:
      return [0, 1, 2, 3, 4, 5, 6]; // All 7 days
    default:
      return [0, 2, 4];
  }
};

/**
 * Several push (or pull) slots end up as the one version that fits the person's strength. The same movement twice in a session
 * helps nobody, so a repeat is replaced by a movement without equipment that is not in the session yet, or left out.
 */
const REPEAT_FILLERS = ['Deadbug (Core Stability)', 'Prone YTWL Scapular Raise', 'Bodyweight Glute Bridge', 'Standard Forearm Plank'];
const replaceRepeats = (planned: IPlannedExercise[], pool: ExerciseCatalogItem[]): IPlannedExercise[] => {
  const used = new Set<string>();
  const taken = new Set(planned.map((e) => e.exerciseName));
  const out: IPlannedExercise[] = [];
  for (const ex of planned) {
    if (!used.has(ex.exerciseName)) {
      used.add(ex.exerciseName);
      out.push(ex);
      continue;
    }
    const filler = REPEAT_FILLERS.map((n) => pool.find((c) => c.name === n)).find((c) => c && !taken.has(c.name));
    if (!filler) continue;
    taken.add(filler.name);
    out.push({
      ...ex, exerciseName: filler.name, targetMuscle: filler.targetMuscle, equipment: filler.equipment, suggestedWeightKg: 0,
      targetReps: filler.isTimeBased ? 20 : filler.defaultRepRange.min, repUnit: filler.isTimeBased ? 'seconds' : 'reps',
      restSeconds: filler.defaultRestSeconds, videoUrl: filler.videoUrl, formTips: filler.formTips, notes: filler.instructions, movementPattern: filler.movementPattern,
    });
  }
  return out;
};

export interface PlanGenerationResult {
  schedule: IPlannedDay[];
  qualityScore: PlanQualityScore;
  balanceMetrics: WeeklyBalanceMetrics;
  explanations?: ExerciseDecisionExplanation[];
}

/**
 * Generate a complete, biomechanically balanced 7-day workout schedule
 */
export const generateBalancedWeeklyPlan = (
  preferences: IPlannerPreferences,
  userEquipmentList: any[] = [],
  userWeightKg: number = 70,
  knownWorkingWeights: Array<{ exerciseName: string; currentWeightKg: number }> = [],
  userBaselinePullups: number = 0,
  userBaselinePushups: number = 5
): PlanGenerationResult => {
  const isBeginner = preferences.experienceLevel === 'beginner';
  const profile = buildEquipmentProfile(userEquipmentList);
  const durationPolicy: DurationPolicy = (preferences as any).durationPolicy || 'approximate_target';
  const targetFocus: TargetFocus = preferences.targetFocus as TargetFocus || 'general_fitness';

  // 1. Filter database catalog down to physical hardware compatible pool
  const compatiblePool = COMPREHENSIVE_EXERCISE_CATALOG.filter(ex =>
    isExerciseCompatibleWithProfile(ex, profile)
  );

  // Fallback to pure floor bodyweight if hardware is completely empty
  const exercisePool = compatiblePool.length > 0
    ? compatiblePool
    : COMPREHENSIVE_EXERCISE_CATALOG.filter(ex =>
        ex.equipment === 'bodyweight' && !ex.pullupBarRequired && !ex.benchRequired
      );

  // 2. Obtain session blueprints for the chosen split
  const blueprints = getSessionBlueprintsForSplit(preferences.splitStyle as SplitStyle);
  const daysCount = Math.min(Math.max(Number(preferences.daysPerWeek) || 3, 1), 7);
  const workoutIndices = chooseWorkoutDays(daysCount, preferences.preferredDays);

  const schedule: IPlannedDay[] = [];
  const weeklyScheduledExercises: ExerciseCatalogItem[] = [];
  const allExplanations: ExerciseDecisionExplanation[] = [];
  let blueprintIndex = 0;

  // Multi-factor fatigue tracking across elapsed calendar days
  let residualAxialHours = 0;
  const residualMuscleRecoveryHours: Record<string, number> = {};

  for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
    const dayName = DAY_NAMES[dayIdx];

    // Each calendar step simulates 24 hours of elapsed recovery
    residualAxialHours = Math.max(0, residualAxialHours - 24);
    for (const m of Object.keys(residualMuscleRecoveryHours)) {
      residualMuscleRecoveryHours[m] = Math.max(0, residualMuscleRecoveryHours[m] - 24);
    }

    const isWorkoutDay = workoutIndices.includes(dayIdx);

    if (!isWorkoutDay) {
      schedule.push({
        dayNumber: dayIdx + 1,
        dayName,
        isRestDay: true,
        title: 'Rest & Neuromuscular Recovery',
        focus: 'Active recovery, soft tissue restoration, and hydration',
        targetMuscles: [],
        estimatedDurationMinutes: 0,
        exercises: [],
      });
      continue;
    }

    // Select blueprint for this session
    const blueprint = blueprints[blueprintIndex % blueprints.length];
    blueprintIndex++;

    const sessionSelectedItems: ExerciseCatalogItem[] = [];
    const recentExercises = weeklyScheduledExercises.slice(-8);
    const unresolvedSlotsInSession: string[] = [];

    // Check if subsequent day (tomorrow) is a heavy lower body / posterior chain day
    const nextDayIdx = dayIdx + 1;
    const isTomorrowWorkoutDay = workoutIndices.includes(nextDayIdx);
    const nextBlueprint = isTomorrowWorkoutDay ? blueprints[blueprintIndex % blueprints.length] : null;
    const tomorrowHasHeavyLegs = nextBlueprint
      ? (nextBlueprint.intent.includes('Lower') || nextBlueprint.intent.includes('Posterior') || nextBlueprint.primaryMuscles.includes('legs'))
      : false;

    // Fill each slot defined in the blueprint
    for (const slot of blueprint.slots) {
      const allowedPatterns = Array.isArray(slot.pattern) ? slot.pattern : [slot.pattern];

      // Filter candidates compatible with slot requirements
      let candidates = exercisePool.filter(ex => allowedPatterns.includes(ex.movementPattern));

      // FATIGUE / RECOVERY SAFEGUARD:
      // If residual axial fatigue is high OR tomorrow has heavy deadlifts, protect spinal recovery in conditioning
      if (tomorrowHasHeavyLegs || residualAxialHours >= 12) {
        if (blueprint.isConditioningSession) {
          // Keep conditioning to upper body and core, non-leg movements
          const nonLegCandidates = candidates.filter(
            c => c.movementPattern !== 'squat' && c.targetMuscle !== 'legs' && c.movementSubtype !== 'plyometric_squat'
          );
          if (nonLegCandidates.length > 0) {
            candidates = nonLegCandidates;
          }
        }
      }

      // If no candidate matches, attempt valid biomechanical substitutions:
      if (candidates.length === 0) {
        let potentialPatterns: string[] = [];
        if (slot.substitutions && slot.substitutions.length > 0) {
          potentialPatterns = slot.substitutions.flatMap((s: any) => {
            const p = typeof s === 'string' ? s : s.pattern;
            return Array.isArray(p) ? p : [p];
          });
        }
        if (potentialPatterns.length === 0) {
          if (allowedPatterns.includes('vertical_pull')) potentialPatterns.push('horizontal_pull');
          if (allowedPatterns.includes('vertical_push')) potentialPatterns.push('horizontal_push');
          if (allowedPatterns.includes('squat')) potentialPatterns.push('lunge_single_leg');
          if (allowedPatterns.includes('hinge')) potentialPatterns.push('squat');
          if (allowedPatterns.includes('shoulder_abduction')) potentialPatterns.push('rear_delt');
          if (allowedPatterns.includes('elbow_flexion')) potentialPatterns.push('horizontal_pull');
          if (allowedPatterns.includes('elbow_extension')) potentialPatterns.push('horizontal_push');
          if (allowedPatterns.includes('lunge_single_leg')) potentialPatterns.push('squat');
        }

        if (potentialPatterns.length > 0) {
          const substituteCandidates = exercisePool.filter(ex => potentialPatterns.includes(ex.movementPattern));
          if (substituteCandidates.length > 0) {
            candidates = substituteCandidates;
          }
        }
      }

      // If STILL empty, do NOT fallback to the entire exercisePool!
      // Mark slot as unresolved so the critical gate can detect unfulfilled intent.
      if (candidates.length === 0) {
        unresolvedSlotsInSession.push(slot.name);
        allExplanations.push({
          exerciseName: 'UNRESOLVED_SLOT',
          slotName: slot.name,
          selectedRationale: `Unresolved movement slot: Blueprint required [${allowedPatterns.join(', ')}], but no physically compatible exercise exists in user inventory.`,
          rejectedCandidates: [],
        });
        continue;
      }

      // Score each candidate
      const scoredCandidates = candidates.map(candidate => ({
        candidate,
        score: scoreExerciseCandidate({
          candidate,
          slot,
          selectedSessionExercises: sessionSelectedItems,
          recentSessionExercises: recentExercises,
          targetFocus,
          experienceLevel: preferences.experienceLevel as ExperienceLevel,
        }),
      }));

      // Sort by highest score
      scoredCandidates.sort((a, b) => b.score - a.score);

      // Pick the best non-duplicate exercise for this slot
      const best = scoredCandidates.find(sc => !sessionSelectedItems.some(s => s.name === sc.candidate.name));
      if (best) {
        sessionSelectedItems.push(best.candidate);
        weeklyScheduledExercises.push(best.candidate);

        // Generate explainability log with full decision factors
        const explanation = explainExerciseDecision(
          best.candidate,
          slot,
          candidates,
          profile,
          sessionSelectedItems,
          recentExercises,
          residualAxialHours >= 12,
          targetFocus,
          preferences.experienceLevel as ExperienceLevel
        );
        allExplanations.push(explanation);
      }
    }

    // Update multi-factor residual fatigue
    for (const ex of sessionSelectedItems) {
      const primaryM = ex.targetMuscle.toLowerCase();
      const baseDemand = ex.recoveryDemandHours || 24;
      if (ex.axialLoading === 'heavy') {
        residualAxialHours = Math.max(residualAxialHours, baseDemand);
      } else if (ex.axialLoading === 'moderate') {
        residualAxialHours = Math.max(residualAxialHours, Math.round(baseDemand * 0.5));
      }
      residualMuscleRecoveryHours[primaryM] = Math.max(residualMuscleRecoveryHours[primaryM] || 0, baseDemand);
    }

    let plannedExercises: IPlannedExercise[] = [];
    let sessionEstimatedMinutes = preferences.sessionDurationMinutes || 45;
    let sessionFocus = blueprint.focus;
    let conditioningProtocolData: IConditioningProtocolData | undefined;

    // Handle Conditioning vs Lifting sessions
    if (blueprint.isConditioningSession) {
      const condPlan = buildConditioningStructure(sessionSelectedItems, sessionEstimatedMinutes);
      sessionEstimatedMinutes = condPlan.estimatedMinutes;
      sessionFocus = `${blueprint.focus} • ${condPlan.sessionNotes}`;
      conditioningProtocolData = condPlan.protocol;

      plannedExercises = sessionSelectedItems.map((ex, idx) => {
        let suggestedWeight = 0;
        if (ex.equipment === 'dumbbell') {
          suggestedWeight = profile.availableDumbbellWeightsKg.length > 0
            ? (profile.availableDumbbellWeightsKg[0] || 4)
            : 6;
        }
        return formatConditioningExercise(ex, condPlan, idx, suggestedWeight);
      });
    } else {
      // Standard lifting session: calibrate sets to duration policy
      const calibrated = calibrateSetsToTimeBudget(
        sessionSelectedItems,
        sessionEstimatedMinutes,
        isBeginner,
        durationPolicy
      );

      const budget = calculateSessionDuration(calibrated, sessionEstimatedMinutes, durationPolicy);
      sessionEstimatedMinutes = budget.totalEstimatedMinutes;

      plannedExercises = calibrated.map(item => {
        const ex = item.exercise;

        // Determine starting weight
        const loggedWw = knownWorkingWeights.find(
          ww => ww.exerciseName.trim().toLowerCase() === ex.name.trim().toLowerCase()
        );

        let suggestedWeight = 0;
        if (loggedWw && loggedWw.currentWeightKg > 0) {
          suggestedWeight = loggedWw.currentWeightKg;
        } else if (ex.equipment === 'dumbbell') {
          const availableWeights = profile.availableDumbbellWeightsKg;
          if (availableWeights.length > 0) {
            if (['legs', 'chest', 'back'].includes(ex.targetMuscle)) {
              suggestedWeight = isBeginner ? (availableWeights[1] || availableWeights[0]) : (availableWeights[2] || availableWeights[0]);
            } else {
              suggestedWeight = availableWeights[0];
            }
          } else {
            suggestedWeight = isBeginner ? 6 : 10;
          }
        } else if (ex.equipment === 'barbell') {
          suggestedWeight = isBeginner ? 20 : 30;
        }

        let exerciseName = ex.name;
        let targetSets = item.sets;
        let targetReps = item.reps;
        let repUnit: 'reps' | 'seconds' = ex.isTimeBased ? 'seconds' : 'reps';
        let restSeconds = item.restSeconds;
        let notes = `${preferences.experienceLevel.toUpperCase()} prescription calibrated for ${targetFocus.replace('_', ' ')}.`;
        let formTips = ex.formTips;

        // Capability-based pull-up calibration with equipment profile
        if (ex.name.toLowerCase().includes('pull-up') || ex.name.toLowerCase().includes('chin-up')) {
          const calibratedPullup = calibratePullupPrescription(userBaselinePullups, profile, isBeginner);
          exerciseName = calibratedPullup.exerciseName;
          targetSets = calibratedPullup.targetSets;
          targetReps = calibratedPullup.targetReps;
          repUnit = calibratedPullup.repUnit;
          restSeconds = calibratedPullup.restSeconds;
          notes = calibratedPullup.coachingNotes;
          formTips = calibratedPullup.formTips;
        }

        // Capability-based push-up calibration
        if (ex.name.toLowerCase().includes('push-up') && !ex.name.toLowerCase().includes('renegade')) {
          const calibratedPushup = calibratePushupPrescription(userBaselinePushups, profile.hasPushupBars, isBeginner);
          exerciseName = calibratedPushup.exerciseName;
          targetSets = calibratedPushup.targetSets;
          targetReps = calibratedPushup.targetReps;
          repUnit = calibratedPushup.repUnit;
          restSeconds = calibratedPushup.restSeconds;
          notes = calibratedPushup.coachingNotes;
          formTips = calibratedPushup.formTips;
        }

        // Nobody new to training, who can do few push-ups, starts with four long sets of squats or lunges either. The plan goes up by
        // itself after every session in which all sets were done.
        if (isBeginner && userBaselinePushups <= 3 && !ex.isTimeBased) {
          targetSets = Math.min(targetSets, 3);
          if (ex.equipment === 'bodyweight' && ex.targetMuscle === 'legs' && ex.mechanic === 'compound') {
            if (ex.movementPattern === 'lunge_single_leg') targetSets = Math.min(targetSets, 2);
            targetReps = Math.max(5, Math.round(targetReps * 0.65));
            notes = 'A gentle start. Stop a set when your form gets worse. When you do every set, the next target goes up a little.';
          }
        }

        // Time-based exercises (like Plank)
        if (ex.isTimeBased) {
          // Someone who can do few push-ups cannot hold a long plank yet either
          targetReps = userBaselinePushups <= 3 ? Math.min(20, ex.defaultTimeSeconds || 35) : ex.defaultTimeSeconds || 35;
          repUnit = 'seconds';
          notes = `Time-based hold: maintain solid abdominal bracing for ${targetReps} seconds per set.`;
        }

        return {
          exerciseName,
          targetMuscle: ex.targetMuscle,
          equipment: ex.equipment,
          targetSets,
          targetReps,
          repUnit,
          suggestedWeightKg: suggestedWeight,
          restSeconds,
          // The calibration above may have named another movement: its video, not the one of the movement it replaced
          videoUrl: exerciseName === ex.name ? ex.videoUrl : COMPREHENSIVE_EXERCISE_CATALOG.find((c) => c.name === exerciseName)?.videoUrl,
          formTips,
          notes,
          movementPattern: ex.movementPattern,
        };
      });
      plannedExercises = replaceRepeats(plannedExercises, exercisePool);
    }

    schedule.push({
      dayNumber: dayIdx + 1,
      dayName,
      isRestDay: false,
      title: blueprint.title,
      focus: sessionFocus,
      targetMuscles: blueprint.primaryMuscles,
      estimatedDurationMinutes: sessionEstimatedMinutes,
      exercises: plannedExercises,
      conditioningProtocol: conditioningProtocolData,
      unresolvedSlots: unresolvedSlotsInSession.length > 0 ? unresolvedSlotsInSession : undefined,
    });
  }

  // Holistic quality scoring with hard critical constraint gates
  const { score: qualityScore, metrics: balanceMetrics } = scorePlanQuality(
    schedule,
    profile,
    preferences.sessionDurationMinutes || 45,
    targetFocus,
    durationPolicy
  );

  return { schedule, qualityScore, balanceMetrics, explanations: allExplanations };
};
