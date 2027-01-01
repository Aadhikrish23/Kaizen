// Centralized TypeScript Interfaces for Kaizen Platform

export interface FoodItem {
  _id: string;
  name: string;
  brand?: string;
  servingSize: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  isCustom: boolean;
  imageUrl?: string;
  externalId?: string;
  basis?: 'per_100g' | 'per_serving';
  servingQty?: number;
  servingUnit?: 'g' | 'ml';
  source?: 'local' | 'spoonacular' | 'openfoodfacts';
}

export interface RecipeIngredient {
  foodId?: string;
  name: string;
  servingSize: string;
  quantity: number;
  // Unknown for imported recipes (not fabricated); only recipe totals are authoritative there
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
}

export interface Recipe {
  _id: string;
  name: string;
  description?: string;
  ingredients: RecipeIngredient[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  imageUrl?: string;
  sourceUrl?: string;
  instructions?: string[];
  prepTimeMinutes?: number;
  cookTimeMinutes?: number;
  servings?: number;
}

export interface ExternalRecipe {
  externalId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  sourceUrl?: string;
  servings: number;
  prepTimeMinutes?: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: Array<{
    name: string;
    amount: number;
    unit: string;
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
  }>;
  instructions: string[];
  source: 'spoonacular' | 'local';
}

export interface WaterLog {
  _id: string;
  amount: number; // in ml
  time: string;   // e.g. "08:30 AM"
  date: string;   // format "YYYY-MM-DD"
  createdAt?: string;
  updatedAt?: string;
}

export interface WeightLog {
  _id: string;
  weight: number; // in kg
  date: string;   // format "YYYY-MM-DD"
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MealLog {
  _id: string;
  name: string;
  calories: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  time: string;   // e.g. "12:45 PM"
  date: string;   // format "YYYY-MM-DD"
  createdAt?: string;
  updatedAt?: string;
  waiting?: boolean; // added offline, not sent yet
}

export interface Exercise {
  _id: string;
  name: string;
  targetMuscle: 'chest' | 'back' | 'legs' | 'shoulders' | 'biceps' | 'triceps' | 'core';
  secondaryMuscles?: string[];
  equipment: 'dumbbell' | 'barbell' | 'bodyweight' | 'band' | 'cable' | 'machine' | 'other';
  instructions?: string;
  gifUrl?: string;
  imageUrl?: string;
  pullupBarRequired?: boolean;
  videoUrl?: string;
  formTips?: string[];
  difficulty?: 'beginner' | 'intermediate' | 'advanced';
  userId?: string;
}

export interface EquipmentItem {
  id: string;
  type: 'dumbbell' | 'barbell' | 'plates' | 'bench' | 'pullup_bar' | 'bands' | 'cable' | 'machine' | 'kettlebell' | 'other';
  name: string;
  availableWeightsKg: number[];
  platePairsKg?: number[];
  barbellWeightKg?: number;
  notes?: string;
}

export interface WorkingWeightHistory {
  date: string;
  weightKg: number;
  reps: number;
  rpe?: number;
}

export interface ExerciseWorkingWeight {
  exerciseName: string;
  exerciseId?: string;
  currentWeightKg: number;
  targetReps: number;
  lastUsedDate: string;
  history: WorkingWeightHistory[];
}

export interface UserInventory {
  _id?: string;
  userId?: string;
  equipment: EquipmentItem[];
  workingWeights: ExerciseWorkingWeight[];
  // true for a brand-new inventory whose equipment the user has not chosen yet
  needsSetup?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkoutSet {
  setNumber: number;
  weightKg: number;
  reps: number;
  rpe?: number; // 1-10
  completed: boolean;
  needsCalibration?: boolean; // weightKg 0 is a placeholder: load unknown
}

export interface WorkoutExercise {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle: string;
  repUnit?: 'reps' | 'seconds'; // timed exercises keep their seconds in `reps`
  eased?: { from: string; sets: number; reps: number; note: string }; // loaded easier after a note about pain or illness
  sets: WorkoutSet[];
}

export interface WorkoutLog {
  _id: string;
  date: string;
  splitName: string;
  muscleGroups: string[];
  exercises: WorkoutExercise[];
  durationMinutes?: number;
  notes?: string;
  totalVolumeKg: number;
  safetyNotice?: string; // only in the answer to a save whose note mentions pain or another warning sign
  createdAt?: string;
  updatedAt?: string;
}

export interface SplitScheduleItem {
  splitName: string;
  targetMuscles: string[];
  status: 'active' | 'upcoming' | 'rest';
  isRestDay?: boolean;
  exercisesCount?: number;
  dayNumber?: number;
}

export interface WorkoutSplitSchedule {
  today: SplitScheduleItem;
  tomorrow: SplitScheduleItem;
}

export interface DailySummary {
  date: string;
  nutrition: {
    totalCalories: number;
    totalProtein: number;
    totalCarbs: number;
    totalFat: number;
    calorieGoal: number;
    meals: MealLog[];
  };
  hydration: {
    totalWater: number;
    waterGoal: number;
    logs: WaterLog[];
  };
  bodyMetrics: {
    weight: number | null;
    targetWeight: number | null; // null: none set
    notice?: string | null; // a kind note when the profile is underweight
  };
  sleep?: {
    logged: boolean;
    durationMinutes: number;
    cyclesCount: number;
    quality: number;
    recoveryScore: number;
    bedtime: string | null;
    wakeTime: string | null;
    deepSleepMinutes: number;
    remSleepMinutes: number;
  };
  strength: {
    workoutCompleted: boolean;
    splitName: string | null;
    totalVolumeKg: number;
    exercisesCount: number; // with at least one set done
    plannedExercisesCount?: number;
    completedSets?: number;
    totalReps?: number;
    totalSeconds?: number;
    workout: WorkoutLog | null;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface PlannedExercise {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle: string;
  equipment: string;
  targetSets: number;
  targetReps: number;
  suggestedWeightKg?: number; // unset until calibrated
  needsCalibration?: boolean;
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

export interface ConditioningProtocolData {
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  roundRestSeconds: number;
  structureType: 'circuit' | 'interval' | 'density';
}

export interface PlannedDay {
  dayNumber: number;
  dayName: string;
  isRestDay: boolean;
  title: string;
  focus: string;
  targetMuscles: string[];
  estimatedDurationMinutes: number;
  exercises: PlannedExercise[];
  conditioningProtocol?: ConditioningProtocolData;
  unresolvedSlots?: string[];
}

export interface DailyAdaptation {
  date: string;
  reason: string;
  type: 'weight_increase' | 'volume_adjustment' | 'rest_shift' | 'deload' | 'streak_milestone' | 'exercise_swap';
  exerciseName?: string;
  oldValue?: number | string;
  newValue?: number | string;
  auto?: { direction: 'up' | 'down' | 'hold'; careful?: 'pain' | 'unwell' }; // from the bodyweight progression after a saved session
}

export interface PlannerPreferences {
  daysPerWeek: number;
  sessionDurationMinutes: number;
  splitStyle: 'full_body' | 'upper_lower' | 'ppl' | 'home_dumbbell';
  experienceLevel: 'beginner' | 'intermediate' | 'advanced';
  targetFocus: 'hypertrophy' | 'strength' | 'fat_loss' | 'general_fitness';
  preferredDays?: string[];
  maxPushups?: number; // how many the person can do in one go
}

export interface UserWorkoutPlan {
  _id?: string;
  userId?: string;
  programName?: string;
  isCustomPlan?: boolean;
  preferences: PlannerPreferences;
  schedule: PlannedDay[];
  dailyAdaptations: DailyAdaptation[];
  adherenceRate: number;
  lastEvaluatedDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SleepLog {
  _id?: string;
  userId?: string;
  date: string; // format "YYYY-MM-DD"
  bedtime: string; // e.g. "23:00"
  wakeTime: string; // e.g. "07:00"
  durationMinutes: number; // e.g. 480
  quality: number; // 1 to 5
  cyclesCount: number; // durationMinutes / 90
  deepSleepMinutes: number;
  remSleepMinutes: number;
  lightSleepMinutes: number;
  awakeMinutes: number;
  recoveryScore: number; // 0 to 100
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CircadianWindow {
  cycles: number;
  durationHours: string;
  label: string;
  desc: string;
  bedtime: string;
}



// --- API response shapes (the client `api` helpers resolve to these payloads) ---
export interface DailyMeals {
  date: string;
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  meals: MealLog[];
}

export interface DailyWater {
  date: string;
  totalAmount: number;
  logs: WaterLog[];
  bottle?: { sizeMl: number; leftMl: number } | null;
}

export interface MeasurementLog {
  _id: string;
  date: string;
  weight?: number;
  bodyFatPercentage?: number;
  chestCm?: number;
  waistCm?: number;
  hipsCm?: number;
  armsCm?: number;
  legsCm?: number;
}

export interface WorkoutRoutine {
  _id: string;
  name: string;
  description?: string;
  exercises: Array<{ exerciseId?: string; exerciseName: string; targetMuscle: string; sets: number; targetReps: string }>;
}

export interface AnalyticsDailyStat {
  date: string;
  waterAmount: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  weight: number | null;
  workoutVolume: number;
  workoutSets?: number;
  workoutReps?: number;
  workoutSeconds?: number;
}

export interface ExerciseProgress {
  exerciseName: string;
  unit: 'reps' | 'seconds';
  sessions: Array<{ date: string; sets: number; total: number; best: number; topWeightKg: number }>;
  best: number;
  bestDate: string;
  topWeightKg: number;
}

export interface AnalyticsData {
  timeRange: string;
  avgCalories: number;
  calorieDays: number; // days the average is about
  proteinDays: number;
  avgProtein: number;
  totalWorkouts: number;
  dailyStats: AnalyticsDailyStat[];
  exerciseProgress?: ExerciseProgress[];
}
