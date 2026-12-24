import { COMPREHENSIVE_EXERCISE_CATALOG } from '../planner/engine/exerciseCatalog';
import { prisma, isUniqueViolation } from '../../config/prisma';
import { toDoc } from '../../utils/doc';
import { AppError } from '../../middleware/errorHandler';


export interface IPlannedExercise {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle: string;
  equipment: string;
  targetSets: number;
  targetReps: number;
  suggestedWeightKg?: number; // unset until calibrated (see needsCalibration)
  needsCalibration?: boolean; // true when no working weight is known for this exercise
  restSeconds: number;
  videoUrl?: string;
  formTips?: string[];
  notes?: string;
  movementPattern?: string;
  repUnit?: 'reps' | 'seconds';
  minReps?: number;
  maxReps?: number;
  rpeTarget?: number;
  isConditioning?: boolean;
}

export interface IConditioningProtocolData {
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  roundRestSeconds: number;
  structureType: 'circuit' | 'interval' | 'density';
}

export interface IPlannedDay {
  dayNumber: number;
  dayName: string;
  isRestDay: boolean;
  title: string;
  focus: string;
  targetMuscles: string[];
  estimatedDurationMinutes: number;
  exercises: IPlannedExercise[];
  conditioningProtocol?: IConditioningProtocolData;
  unresolvedSlots?: string[];
}

/** What an automatic change replaced, so that correcting the same day's log can take it back first. */
export interface IAdaptationUndo {
  direction: 'up' | 'hold' | 'down';
  careful?: 'pain' | 'unwell'; // the note of that session mentioned pain or feeling unwell
  before: Array<{ dayNumber: number; exercise: IPlannedExercise }>;
  after: { exerciseName: string; targetSets: number; targetReps: number };
}

export interface IDailyAdaptation {
  date: string;
  reason: string;
  type: 'weight_increase' | 'volume_adjustment' | 'rest_shift' | 'deload' | 'streak_milestone' | 'exercise_swap';
  exerciseName?: string;
  oldValue?: number | string;
  newValue?: number | string;
  auto?: IAdaptationUndo; // set by the bodyweight progression after a logged session
}

export interface IPlannerPreferences {
  daysPerWeek: number;
  sessionDurationMinutes: number;
  splitStyle: 'full_body' | 'upper_lower' | 'ppl' | 'home_dumbbell';
  experienceLevel: 'beginner' | 'intermediate' | 'advanced';
  targetFocus: 'hypertrophy' | 'strength' | 'fat_loss' | 'general_fitness';
  preferredDays?: string[];
  maxPushups?: number; // most push-ups in a row, as the person told us
  maxPullups?: number;
}

export interface IUserWorkoutPlan {
  _id: string;
  id: string;
  userId: string;
  programName?: string;
  isCustomPlan?: boolean;
  preferences: IPlannerPreferences;
  schedule: IPlannedDay[];
  dailyAdaptations: IDailyAdaptation[];
  adherenceRate: number;
  lastEvaluatedDate?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const MAX_HISTORY = 30; // entries kept of what changed in a plan

const PLAN_NULLS = ['lastEvaluatedDate'] as const;

/** Defaults the old Mongoose subdocument schemas applied on save (JSON columns do not apply any). */
export const applyPlanDefaults = (plan: any): any => {
  const prefs = plan.preferences ?? {};
  plan.preferences = {
    daysPerWeek: 3,
    sessionDurationMinutes: 45,
    durationPolicy: 'approximate_target',
    splitStyle: 'full_body',
    experienceLevel: 'beginner',
    targetFocus: 'general_fitness',
    ...prefs,
  };
  plan.schedule = (plan.schedule ?? []).map((d: any) => ({
    isRestDay: false,
    estimatedDurationMinutes: 45,
    targetMuscles: [],
    ...d,
    exercises: (d.exercises ?? []).map((e: any) => ({
      targetSets: 3,
      targetReps: 10,
      restSeconds: 60,
      needsCalibration: false,
      repUnit: 'reps',
      isConditioning: false,
      ...e,
    })),
  }));
  plan.dailyAdaptations = plan.dailyAdaptations ?? [];
  return plan;
};

/** Day 1 is always Monday. Plans generated earlier can carry the wrong weekday on some days; a name the person chose is kept. */
export const repairDayNames = (schedule: IPlannedDay[]): IPlannedDay[] =>
  schedule.map((d) => {
    const right = DAY_NAMES[d.dayNumber - 1];
    return right && d.dayName !== right && DAY_NAMES.includes(d.dayName) ? { ...d, dayName: right } : d;
  });

const CATALOG_VIDEO = new Map(COMPREHENSIVE_EXERCISE_CATALOG.map((e) => [e.name.toLowerCase(), e.videoUrl]));
// Earlier versions put one of these on every exercise that had no video of its own
const OLD_STAND_INS = ['https://www.youtube.com/embed/rT7DgCr-3pg', 'https://www.youtube.com/embed/IODxDxX7oi4'];

/** A stored plan shows the video of the exercise it names, or none: never the video of another movement. */
export const withOwnVideos = (schedule: IPlannedDay[]): IPlannedDay[] =>
  schedule.map((d) => ({
    ...d,
    exercises: (d.exercises ?? []).map((e) => {
      const name = String(e.exerciseName).trim().toLowerCase();
      const own = CATALOG_VIDEO.has(name) ? CATALOG_VIDEO.get(name) : e.videoUrl && !OLD_STAND_INS.includes(e.videoUrl) ? e.videoUrl : undefined;
      const { videoUrl: _stored, ...rest } = e;
      return own ? { ...rest, videoUrl: own } : rest;
    }),
  }));

const HOW_TO = new Map(
  COMPREHENSIVE_EXERCISE_CATALOG.filter((e) => e.equipment === 'bodyweight').map((e) => [e.name.toLowerCase(), [e.instructions, ...e.formTips]])
);

/** Bodyweight exercises of a generated plan always show the current how-to of the catalog: first what to do, then what to watch. */
export const withCurrentSteps = (schedule: IPlannedDay[]): IPlannedDay[] =>
  schedule.map((d) => ({
    ...d,
    exercises: (d.exercises ?? []).map((e) => {
      const steps = HOW_TO.get(String(e.exerciseName).toLowerCase());
      return steps ? { ...e, formTips: [...steps] } : e;
    }),
  }));

/** The user's plan as a plain mutable document (or null). Change it in place, then call savePlan. */
export const loadPlan = async (userId: string): Promise<IUserWorkoutPlan | null> => {
  const plan: IUserWorkoutPlan | null = toDoc(await prisma.userWorkoutPlan.findUnique({ where: { userId } }), PLAN_NULLS);
  if (plan && Array.isArray(plan.schedule)) {
    plan.schedule = withOwnVideos(repairDayNames(plan.schedule));
    if (!plan.isCustomPlan) plan.schedule = withCurrentSteps(plan.schedule);
  }
  return plan;
};

/** A not-yet-saved plan with the schema defaults the model used to apply. */
export const newPlan = (fields: Partial<IUserWorkoutPlan> & { userId: string }): IUserWorkoutPlan =>
  applyPlanDefaults({
    programName: 'Custom Split',
    isCustomPlan: false,
    adherenceRate: 100,
    schedule: [],
    dailyAdaptations: [],
    ...fields,
  });

/** Persist the plan (insert or replace by user) and return the stored document. */
export const savePlan = async (plan: IUserWorkoutPlan): Promise<IUserWorkoutPlan> => {
  applyPlanDefaults(plan);
  const data = {
    programName: plan.programName ?? 'Custom Split',
    isCustomPlan: plan.isCustomPlan ?? false,
    preferences: plan.preferences as any,
    schedule: plan.schedule as any,
    dailyAdaptations: plan.dailyAdaptations.slice(0, MAX_HISTORY) as any, // newest first
    adherenceRate: plan.adherenceRate ?? 100,
    lastEvaluatedDate: plan.lastEvaluatedDate ?? null,
  };
  let row;
  if (plan.id) {
    // A loaded plan is only written if nobody else saved it since it was read (the old Mongoose version check)
    [row] = await prisma.userWorkoutPlan.updateManyAndReturn({ where: { id: plan.id, userId: plan.userId, updatedAt: plan.updatedAt }, data });
    if (!row) throw new AppError(409, 'CONFLICT', 'Your plan was changed by another request. Reload and try again.');
  } else {
    row = await prisma.userWorkoutPlan.upsert({ where: { userId: plan.userId }, create: { userId: plan.userId, ...data }, update: data });
  }
  const saved = toDoc(row, PLAN_NULLS) as IUserWorkoutPlan;
  Object.assign(plan, { id: saved.id, _id: saved._id, updatedAt: saved.updatedAt }); // the same object can be saved again
  return saved;
};

export const deletePlanRow = async (userId: string): Promise<void> => {
  await prisma.userWorkoutPlan.deleteMany({ where: { userId } });
};

export { isUniqueViolation };
