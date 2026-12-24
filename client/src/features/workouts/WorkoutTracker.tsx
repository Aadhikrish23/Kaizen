import { parseLocalDate } from '../../utils/date';
import React, { useState, useEffect, useRef } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingState } from '../../components/ui/LoadingState';
import { ConfirmReplace, isCompletedSetsConflict } from '../../components/ui/ConfirmReplace';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { useRecentWorkouts, useSplitSchedule, useWorkoutLogs, useAddWorkoutLog, useDeleteWorkoutLog } from '../../services/workoutService';
import { useExercises, useAddExercise } from '../../services/exerciseService';
import { useInventory } from '../../services/inventoryService';
import { useUserPlan, useActivatePlannedDay } from '../../services/plannerService';
import { WorkoutLog, WorkoutSplitSchedule, Exercise, WorkoutExercise } from '../../types';
import { Dumbbell, Plus, Trash2, CheckCircle2, Circle, Calendar, Flame, Clock, BookOpen, Play, TrendingUp } from 'lucide-react';
import { ExerciseCatalogModal } from './ExerciseCatalogModal';
import { ExerciseVideoModal } from './ExerciseVideoModal';
import { isExerciseCompatibleWithEquipment } from '../planner/SwapExerciseModal';
import { useAuth } from '../../contexts/AuthContext';
import { blankTickedSets, carefulReminder, daysSinceTraining, describeTotals, halveSets, isTimed, LONG_BREAK_DAYS, readDraft, removeDraft, sessionTotals, setProblem, welcomeBack, writeDraft } from './session';

interface WorkoutTrackerProps {
  currentDate: string;
  onUpdate?: () => void;
  onNavigateToPlanner?: () => void;
}

export const WorkoutTracker: React.FC<WorkoutTrackerProps> = ({ currentDate, onUpdate, onNavigateToPlanner }) => {
  const { data: workoutData, isLoading: loadingWorkout, isFetching: fetchingWorkout, error: workoutError, refetch: refetchWorkout } = useWorkoutLogs(currentDate);
  const { data: recentWorkouts } = useRecentWorkouts();
  const { data: catalogData, isLoading: loadingCatalog, isFetching: fetchingCatalog, error: catalogError, refetch: refetchCatalog } = useExercises();
  const { data: inventory } = useInventory();
  const { data: userPlan, isPending: planPending } = useUserPlan();
  const { data: scheduleData, isLoading: loadingSchedule } = useSplitSchedule(currentDate, !planPending);
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const { mutateAsync: addWorkoutLog, isPending: isSaving } = useAddWorkoutLog();
  const { mutateAsync: addExercise } = useAddExercise();
  const { mutateAsync: activatePlannedDay, isPending: isActivatingPlan } = useActivatePlannedDay();
  const { mutateAsync: deleteWorkoutLog, isPending: isDeletingWorkout } = useDeleteWorkoutLog(currentDate);

  const schedule: WorkoutSplitSchedule | null = (scheduleData as any) || null;
  const currentWorkout: WorkoutLog | null = Array.isArray(workoutData) ? (workoutData[0] as any) : ((workoutData as any) || null);
  const exercisesCatalog: Exercise[] = (catalogData as any) || [];

  const jsDay = parseLocalDate(currentDate).getDay(); // 0 is Sun, 1 is Mon...
  const currentDayNumber = jsDay === 0 ? 7 : jsDay;
  const todayPlannedDay = userPlan?.schedule?.find((d: any) => d.dayNumber === currentDayNumber);
  const availableDaysWithExercises = (userPlan?.schedule || []).filter(
    (d: any) => !d.isRestDay && d.exercises && d.exercises.length > 0
  );

  const [pendingReplaceDay, setPendingReplaceDay] = useState<number | null>(null);

  const activateDay = async (dayNumber: number, force = false) => {
    try {
      setError(null);
      await activatePlannedDay(force ? { dayNumber, date: currentDate, force: true } : { dayNumber, date: currentDate });
      setPendingReplaceDay(null);
      forgetUnsaved();
    } catch (err: any) {
      if (isCompletedSetsConflict(err)) {
        setPendingReplaceDay(dayNumber);
        return;
      }
      setPendingReplaceDay(null);
      setError(err.message || 'Failed to load planned routine');
    }
  };

  const handleLoadPlannedRoutine = () =>
    activateDay(todayPlannedDay?.dayNumber || (schedule?.today as any)?.dayNumber || currentDayNumber);

  const handleLoadDayRoutine = (dayNumber: number) => activateDay(dayNumber);

  const [selectedSplitName, setSelectedSplitName] = useState('Push Day');
  const [activeExercises, setActiveExercises] = useState<WorkoutExercise[]>([]);
  const [duration, setDuration] = useState('45');
  const [notes, setNotes] = useState('');
  
  // Custom Exercise modal/form state
  const [showNewExercise, setShowNewExercise] = useState(false);
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [selectedVideoExercise, setSelectedVideoExercise] = useState<Exercise | null>(null);
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<'chest' | 'back' | 'legs' | 'shoulders' | 'biceps' | 'triceps' | 'core'>('chest');
  const [newExEquipment, setNewExEquipment] = useState<'dumbbell' | 'barbell' | 'bodyweight' | 'band' | 'cable' | 'machine' | 'other'>('dumbbell');

  const [error, setError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null); // answer to a note about pain

  // --- unsaved work ---------------------------------------------------------------------------------------------------
  // Everything typed is kept on this device until it is saved, so leaving the page, a reload or a lost connection loses nothing.
  const [dirty, setDirtyState] = useState(false);
  const dirtyNow = useRef(false); // the same, readable inside effects without waiting for a render
  const setDirty = (value: boolean) => {
    dirtyNow.current = value;
    setDirtyState(value);
  };
  const [conflict, setConflict] = useState(false);
  const [undo, setUndo] = useState<{ text: string; exercises: WorkoutExercise[] } | null>(null);
  const [showAllExercises, setShowAllExercises] = useState(false);
  const base = useRef<string | null>(null); // `updatedAt` of the saved workout these edits started from
  const edits = useRef(0); // counts edits, so that one made while a save is running is not taken for saved
  const shownDate = useRef<string | null>(null);

  const showSaved = (workout: WorkoutLog | null) => {
    base.current = workout?.updatedAt ?? null;
    setSelectedSplitName(workout?.splitName ?? schedule?.today.splitName ?? '');
    setActiveExercises(workout?.exercises ?? []);
    setDuration(workout?.durationMinutes ? workout.durationMinutes.toString() : '45');
    setNotes(workout?.notes || '');
    setDirty(false);
    setConflict(false);
    setUndo(null);
  };

  const forgetUnsaved = () => {
    removeDraft(localStorage, userId, currentDate);
    setDirty(false);
    setConflict(false);
    setUndo(null);
  };

  const touched = () => {
    edits.current += 1;
    setDirty(true);
    setSavedSuccess(false);
  };
  const editExercises = (next: WorkoutExercise[]) => {
    setActiveExercises(next);
    setUndo(null);
    touched();
  };

  useEffect(() => {
    if (loadingWorkout) return;
    const newDate = shownDate.current !== currentDate;
    if (newDate) {
      shownDate.current = currentDate;
      setError(null);
      setSavedSuccess(false);
      setSafetyNotice(null);
      const draft = readDraft<WorkoutExercise>(localStorage, userId, currentDate);
      if (draft) {
        showSaved(null);
        base.current = draft.baseUpdatedAt;
        setSelectedSplitName(draft.splitName);
        setActiveExercises(draft.exercises);
        setDuration(draft.duration);
        setNotes(draft.notes);
        setDirty(true);
        return;
      }
    } else if (dirtyNow.current) {
      return; // never replace what is being typed
    }
    showSaved(currentWorkout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentWorkout, schedule, currentDate, loadingWorkout, dirty]);

  useEffect(() => {
    if (!dirty || shownDate.current !== currentDate) return;
    writeDraft(localStorage, userId, currentDate, { splitName: selectedSplitName, exercises: activeExercises, duration, notes, baseUpdatedAt: base.current });
  }, [dirty, activeExercises, selectedSplitName, duration, notes, currentDate, userId]);

  // The exercise list is not waited for: today's sets can be logged without it
  const isLoading = loadingSchedule || loadingWorkout;

  // Never show (or save) one day's exercises under another day's date while that day is loading
  if (loadingWorkout || (isLoading && !currentWorkout && activeExercises.length === 0)) {
    return <LoadingState message="Loading workout session..." />;
  }

  // Exercise additions to workout session (inventory-aware default weights)
  const handleAddExerciseToSession = (exercise: Exercise) => {
    let initialWeight = 15;
    const workingWeight = inventory?.workingWeights?.find(
      (ww) => ww.exerciseName.toLowerCase() === exercise.name.toLowerCase()
    );
    if (workingWeight && workingWeight.currentWeightKg > 0) {
      initialWeight = workingWeight.currentWeightKg;
    } else if (exercise.equipment === 'bodyweight') {
      initialWeight = 0;
    } else if (exercise.equipment === 'barbell') {
      initialWeight = 20;
    } else if (exercise.equipment === 'dumbbell' && inventory?.equipment) {
      const db = inventory.equipment.find((e) => e.type === 'dumbbell');
      if (db?.availableWeightsKg?.length) {
        initialWeight = db.availableWeightsKg[0] || 10;
      }
    }

    // Nothing is ticked beforehand: only what was really done counts
    const reps = isTimed({ exerciseName: exercise.name }) ? 20 : 10;
    const newEx: WorkoutExercise = {
      exerciseId: exercise._id,
      exerciseName: exercise.name,
      targetMuscle: exercise.targetMuscle,
      ...(isTimed({ exerciseName: exercise.name }) ? { repUnit: 'seconds' as const } : {}),
      sets: [1, 2, 3].map((setNumber) => ({ setNumber, weightKg: initialWeight, reps, completed: false }))
    };
    editExercises([...activeExercises, newEx]);
  };

  const handleOpenVideoForExercise = (exerciseName: string) => {
    const found = exercisesCatalog.find(
      (e) => e.name.toLowerCase() === exerciseName.toLowerCase()
    );
    if (found) {
      setSelectedVideoExercise(found);
    } else {
      setSelectedVideoExercise({
        _id: 'temp',
        name: exerciseName,
        targetMuscle: 'chest',
        equipment: 'dumbbell',
        instructions: '',
      });
    }
    setIsVideoModalOpen(true);
  };

  const handleClearSession = async () => {
    if (activeExercises.length > 0 && !window.confirm('Clear all movements and discard this active workout session?')) {
      return;
    }
    try {
      setError(null);
      if (currentWorkout && (currentWorkout as any)._id) {
        await deleteWorkoutLog((currentWorkout as any)._id);
      }
      forgetUnsaved();
      base.current = null;
      setActiveExercises([]);
      setSelectedSplitName('');
      setDuration('45');
      setNotes('');
      setSavedSuccess(false);
      if (onUpdate) onUpdate();
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || 'Failed to clear session');
    }
  };

  const removeWithUndo = (text: string, next: WorkoutExercise[]) => {
    const before = activeExercises;
    editExercises(next);
    setUndo({ text, exercises: before });
  };

  const handleRemoveExerciseFromSession = (index: number) =>
    removeWithUndo(`${activeExercises[index].exerciseName} removed.`, activeExercises.filter((_, i) => i !== index));

  const changeSets = (exerciseIndex: number, change: (sets: WorkoutExercise['sets']) => WorkoutExercise['sets']) =>
    activeExercises.map((ex, i) => (i === exerciseIndex ? { ...ex, sets: change(ex.sets).map((x, n) => ({ ...x, setNumber: n + 1 })) } : ex));

  const handleAddSet = (exerciseIndex: number) =>
    editExercises(changeSets(exerciseIndex, (sets) => {
      const prevSet = sets[sets.length - 1];
      return [...sets, { setNumber: 0, weightKg: prevSet?.weightKg ?? 0, reps: prevSet?.reps ?? 10, completed: false }];
    }));

  const handleSetChange = (
    exerciseIndex: number,
    setIndex: number,
    field: 'weightKg' | 'reps' | 'rpe' | 'completed',
    value: number | boolean | undefined
  ) => editExercises(changeSets(exerciseIndex, (sets) => sets.map((x, i) => (i === setIndex ? { ...x, [field]: value } : x))));

  const handleRemoveSet = (exerciseIndex: number, setIndex: number) =>
    removeWithUndo(
      `Set ${setIndex + 1} of ${activeExercises[exerciseIndex].exerciseName} removed.`,
      changeSets(exerciseIndex, (sets) => sets.filter((_, i) => i !== setIndex))
    );

  const handleSaveWorkout = async (replaceNewer = false) => {
    if (isSaving) return;
    if (activeExercises.length === 0) {
      setError(currentWorkout
        ? 'There are no exercises left. Use "Clear Session" to delete the saved workout of this day, or add an exercise.'
        : 'Please add at least one exercise to save your workout session.');
      return;
    }

    const problem = setProblem(activeExercises);
    if (problem) {
      setError(problem);
      return;
    }

    const editsSent = edits.current;
    try {
      setError(null);
      const minutes = duration ? parseInt(duration, 10) : 45;
      const saved = await addWorkoutLog({
        date: currentDate,
        splitName: selectedSplitName.trim() || 'Workout',
        muscleGroups: Array.from(new Set(activeExercises.map(e => e.targetMuscle))),
        exercises: activeExercises,
        durationMinutes: Number.isFinite(minutes) ? minutes : 45,
        notes,
        ...(replaceNewer ? {} : { baseUpdatedAt: base.current }),
      });
      base.current = saved?.updatedAt ?? null;
      setConflict(false);
      setUndo(null);
      if (edits.current === editsSent) forgetUnsaved();
      setSavedSuccess(true);
      setSafetyNotice(saved?.safetyNotice ?? null);
      if (onUpdate) onUpdate();
    } catch (err) {
      if ((err as { code?: string }).code === 'WORKOUT_CHANGED') {
        setConflict(true);
        return;
      }
      setError((err as Error).message);
    }
  };

  const handleLoadNewer = async () => {
    setError(null);
    const { data: latest } = await refetchWorkout();
    removeDraft(localStorage, userId, currentDate);
    showSaved((Array.isArray(latest) ? latest[0] : latest) ?? null);
  };

  const handleCreateCustomExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExName) return;

    try {
      await addExercise({
        name: newExName,
        targetMuscle: newExMuscle,
        equipment: newExEquipment
      });
      // Optionally we might want to wait and get the created exercise to add it directly to session, 
      // but without the full return type from addExercise we can just close the modal.
      setNewExName('');
      setShowNewExercise(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // What is ticked so far, and what the plan says about next time after this day was saved
  const totals = sessionTotals(activeExercises);
  const nextTime = dirty ? [] : (userPlan?.dailyAdaptations ?? []).filter((a) => a.date === currentDate && a.auto);

  // Before the first set is done: after a break, or after a note about pain
  const beforeStart = totals.sets === 0;
  const daysAway = beforeStart && Array.isArray(recentWorkouts) ? daysSinceTraining(recentWorkouts, currentDate) : null;
  const welcome = welcomeBack(daysAway);
  const reminder = beforeStart ? carefulReminder(userPlan?.dailyAdaptations ?? [], (activeExercises.length ? activeExercises : todayPlannedDay?.exercises ?? []).map((e: Pick<WorkoutExercise, 'exerciseName' | 'eased'>) => e.eased?.from ?? e.exerciseName), currentDate) : '';
  const canHalve = (daysAway ?? 0) >= LONG_BREAK_DAYS && activeExercises.some((e) => e.sets.length > 2);
  const blanks = blankTickedSets(activeExercises);

  const canDo = (ex: Exercise) => isExerciseCompatibleWithEquipment(ex, inventory?.equipment ?? []);
  const directory = showAllExercises ? exercisesCatalog : exercisesCatalog.filter(canDo);
  const isRestToday = (todayPlannedDay ? todayPlannedDay.isRestDay : schedule?.today.isRestDay) && activeExercises.length === 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-kaizen-border">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-control bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <Dumbbell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Today's workout</h2>
              <p className="text-xs text-kaizen-muted font-mono">Your exercises and sets for today</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="px-3 py-1.5 rounded-control bg-kaizen-surface border border-kaizen-border text-xs font-mono text-kaizen-muted flex items-center gap-1.5 shadow-subtle">
            <Flame className="w-3.5 h-3.5 text-rose-400" />
            <span>Done:</span> <strong className="text-rose-400 font-bold">{describeTotals(totals)}</strong>
          </div>
          {onNavigateToPlanner && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onNavigateToPlanner}
              className="gap-1.5 text-xs text-kaizen-text border-kaizen-border hover:border-emerald-500/50"
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-400" /> Workout Planner
            </Button>
          )}
          {activeExercises.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={isDeletingWorkout}
              onClick={handleClearSession}
              className="gap-1.5 text-xs text-rose-400/90 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20"
              title="Discard all exercises and clear this active workout session"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isDeletingWorkout ? 'Clearing...' : 'Clear Session'}
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => handleSaveWorkout()} disabled={isSaving} className="font-semibold shadow-glow-emerald">
            {isSaving ? 'Saving...' : currentWorkout ? 'Update Session' : 'Save Session'}
          </Button>
        </div>
      </div>

      {pendingReplaceDay !== null && (
        <ConfirmReplace
          isPending={isActivatingPlan}
          onReplace={() => activateDay(pendingReplaceDay, true)}
          onCancel={() => setPendingReplaceDay(null)}
        />
      )}

      {error && (
        <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-mono rounded-control">
          {error}
        </div>
      )}

      {workoutData === undefined && !loadingWorkout && (
        <LoadFailed what="The workout of this day" error={workoutError} onRetry={() => void refetchWorkout()} retrying={fetchingWorkout} />
      )}

      {welcome && (
        <div role="note" className="p-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-100 text-sm rounded-control space-y-3">
          <p>{welcome}</p>
          {canHalve && <Button type="button" variant="secondary" size="sm" onClick={() => removeWithUndo('Every exercise has about half of its sets now.', halveSets(activeExercises))}>Give me half of the sets</Button>}
        </div>
      )}

      {reminder && <div role="note" className="p-4 bg-amber-500/10 border border-amber-500/30 text-amber-100 text-sm rounded-control">{reminder}</div>}

      {dirty && !conflict && (
        <div role="status" className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs rounded-control flex flex-wrap items-center justify-between gap-2">
          <span>Not saved yet. Your entries are kept on this device until you press {currentWorkout ? 'Update Session' : 'Save Session'}.</span>
          <button type="button" className="underline py-1" onClick={() => { if (window.confirm('Throw away the changes that are not saved?')) void handleLoadNewer(); }}>
            Discard changes
          </button>
        </div>
      )}

      {conflict && (
        <div role="alertdialog" aria-label="This workout was changed somewhere else" className="p-4 rounded-control bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-3">
          <p className="text-sm font-semibold">This workout was changed somewhere else</p>
          <p className="text-xs">Another tab or device saved this day after you opened it here. Nothing was overwritten. Which one do you want to keep?</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { if (window.confirm('Show the other one? What you entered here is then thrown away.')) void handleLoadNewer(); }}>Show the other one</Button>
            <Button variant="danger" size="sm" disabled={isSaving} onClick={() => handleSaveWorkout(true)}>Keep mine and replace it</Button>
          </div>
        </div>
      )}

      {savedSuccess && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs rounded-control font-mono flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {totals.sets > 0 ? 'Workout session recorded successfully!' : 'Saved, but no set is ticked as done yet. Tick the sets you did and save again.'}
        </div>
      )}

      {blanks > 0 && (
        <div role="note" className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-100 text-sm rounded-control">
          {blanks === 1 ? 'One ticked set has' : `${blanks} ticked sets have`} no number yet, so {blanks === 1 ? 'it does' : 'they do'} not count. Fill in what you did, or untick {blanks === 1 ? 'it' : 'them'}.
        </div>
      )}

      {safetyNotice && (
        <div role="alert" className="p-4 bg-amber-500/10 border border-amber-500/30 text-amber-100 text-sm rounded-control whitespace-pre-line">{safetyNotice}</div>
      )}

      {nextTime.length > 0 && (
        <div className="p-4 bg-kaizen-surface border border-emerald-500/30 rounded-structural space-y-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><TrendingUp className="w-4 h-4 text-emerald-400" /> For next time</h3>
          <ul className="space-y-1.5 text-xs text-kaizen-text">
            {nextTime.map((a, i) => (
              <li key={i} className={a.auto?.careful ? 'text-amber-100' : undefined}><strong className={a.auto?.careful ? 'text-amber-300' : 'text-emerald-300'}>{a.exerciseName}:</strong> {a.reason}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Split Schedule Banner: Today vs Tomorrow */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Today */}
        <div className="p-4 sm:p-5 bg-kaizen-surface border border-kaizen-border rounded-structural flex items-start justify-between card-sheen shadow-subtle">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-400 inline-block"></span>
              <span className="text-xs font-mono text-kaizen-muted uppercase tracking-wider">Today's Focus</span>
              <Badge variant={isRestToday ? 'neutral' : 'rose'} size="sm">
                {isRestToday ? 'Rest' : activeExercises.length === 0 ? 'Planned' : 'Active'}
              </Badge>
            </div>
            <h3 className="font-display font-bold text-lg text-white">
              {activeExercises.length > 0
                ? (selectedSplitName || schedule?.today.splitName || 'Active Workout')
                : (todayPlannedDay?.title || schedule?.today.splitName || 'Rest & Recovery')}
            </h3>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              {schedule?.today.targetMuscles && schedule.today.targetMuscles.length > 0 ? (
                schedule.today.targetMuscles.map((m: string) => (
                  <span key={m} className="text-xs font-mono px-2 py-0.5 bg-kaizen-bg border border-kaizen-border rounded text-kaizen-muted uppercase">
                    {m}
                  </span>
                ))
              ) : (
                <span className="text-xs font-mono text-kaizen-subtle">
                  {isRestToday ? 'Recovery / Rest Day' : 'Custom Session'}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="text-xs font-mono text-kaizen-subtle uppercase">Split Name:</span>
            <input
              type="text"
              value={selectedSplitName}
              onChange={(e) => { setSelectedSplitName(e.target.value); touched(); }}
              maxLength={200}
              aria-label="Workout name"
              className="text-xs font-mono bg-kaizen-bg border border-kaizen-border rounded-control px-2.5 py-1.5 text-white w-40 focus:border-rose-500 outline-none"
              placeholder="e.g. Push Day"
              title="Edit today's split name"
            />
          </div>
        </div>

        {/* Tomorrow */}
        <div className="p-4 sm:p-5 bg-kaizen-surface/60 border border-kaizen-border rounded-structural flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Clock className="w-3.5 h-3.5 text-kaizen-muted" />
              <span className="text-xs font-mono text-kaizen-muted uppercase tracking-wider">Tomorrow's Preview</span>
              <Badge variant="neutral" size="sm">
                {schedule?.tomorrow.isRestDay ? 'Rest' : 'Upcoming'}
              </Badge>
            </div>
            <h3 className="font-semibold text-base text-kaizen-text">
              {schedule?.tomorrow.splitName || 'Rest & Recovery'}
            </h3>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              {schedule?.tomorrow.targetMuscles && schedule.tomorrow.targetMuscles.length > 0 ? (
                schedule.tomorrow.targetMuscles.map((m: string) => (
                  <span key={m} className="text-xs font-mono px-2 py-0.5 bg-kaizen-bg border border-kaizen-border rounded-sm text-kaizen-muted uppercase">
                    {m}
                  </span>
                ))
              ) : (
                <span className="text-xs font-mono text-kaizen-subtle">
                  Recovery / Rest Day
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Exercise Logger & Catalog */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Session Exercises & Set Tables */}
        <div className="lg:col-span-8 space-y-4">
          {activeExercises.length === 0 ? (
            <div className="p-10 text-center border border-dashed border-kaizen-border rounded-structural bg-kaizen-surface/40 space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-kaizen-workout/10 border border-kaizen-workout/20 flex items-center justify-center text-kaizen-workout">
                <Dumbbell className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-semibold text-base text-kaizen-text">No exercises added to this session yet</h4>
                <p className="text-xs text-kaizen-muted mt-1 max-w-md mx-auto">
                  {todayPlannedDay && !todayPlannedDay.isRestDay && todayPlannedDay.exercises?.length > 0
                    ? `You have a planned ${todayPlannedDay.title} scheduled for today with ${todayPlannedDay.exercises.length} exercises. Load it with 1 click or choose movements manually.`
                    : availableDaysWithExercises.length > 0
                    ? 'Load a routine from your custom weekly split, or select movements from the directory.'
                    : 'Select exercises from your directory on the right, or configure a routine in your Workout Planner.'}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                {todayPlannedDay && !todayPlannedDay.isRestDay && todayPlannedDay.exercises?.length > 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isActivatingPlan}
                    onClick={handleLoadPlannedRoutine}
                    className="gap-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-kaizen-bg"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isActivatingPlan ? 'Loading Routine...' : `Load Planned Routine (${todayPlannedDay.title})`}
                  </Button>
                ) : (
                  availableDaysWithExercises.map((d: any) => (
                    <Button
                      key={d.dayNumber}
                      variant="primary"
                      size="sm"
                      disabled={isActivatingPlan}
                      onClick={() => handleLoadDayRoutine(d.dayNumber)}
                      className="gap-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-kaizen-bg"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isActivatingPlan ? 'Loading...' : `Load Routine: ${d.title} (${d.exercises.length} moves)`}
                    </Button>
                  ))
                )}
                {onNavigateToPlanner && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onNavigateToPlanner}
                    className="gap-1.5 text-xs text-kaizen-muted hover:text-kaizen-text border-kaizen-border"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Open Workout Planner
                  </Button>
                )}
              </div>
            </div>
          ) : (
            activeExercises.map((ex, exIndex) => (
              <div key={exIndex} className="p-3 sm:p-5 bg-kaizen-surface border border-kaizen-border rounded-structural space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-kaizen-border/60">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <h4 className="font-bold text-sm text-kaizen-text break-words min-w-0">{ex.exerciseName}</h4>
                    <Badge variant="rose" size="sm">{ex.targetMuscle}</Badge>
                    <button
                      type="button"
                      onClick={() => handleOpenVideoForExercise(ex.exerciseName)}
                      className="inline-flex items-center gap-1.5 min-h-[2.25rem] text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors bg-emerald-500/10 px-3 py-1 rounded border border-emerald-500/20"
                      title="How to do this exercise"
                    >
                      <Play className="w-2.5 h-2.5 fill-current" /> How to
                    </button>
                  </div>
                  <button
                    onClick={() => handleRemoveExerciseFromSession(exIndex)}
                    className="text-kaizen-subtle hover:text-rose-400 p-2.5 transition-colors shrink-0"
                    title="Remove exercise"
                    aria-label={`Remove ${ex.exerciseName}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {ex.sets.some(s => s.needsCalibration && !s.completed && s.weightKg === 0) && (
                  <p className="mb-2 text-xs font-mono text-amber-300">
                    No working weight known yet: enter the weight you use for the first set. It will be saved as your starting weight.
                  </p>
                )}

                {ex.eased && <p role="note" className="text-sm text-amber-100 bg-amber-500/10 border border-amber-500/30 rounded-control p-3">{ex.eased.note}</p>}

                {/* Set-by-Set Logging Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left font-mono text-xs">
                    <thead>
                      <tr className="text-kaizen-subtle border-b border-kaizen-border/40 pb-1">
                        <th className="py-1 px-1 sm:px-2">SET</th>
                        <th className="py-1 px-1 sm:px-2">KG</th>
                        <th className="py-1 px-1 sm:px-2">{isTimed(ex) ? 'SECONDS' : 'REPS'}</th>
                        <th className="py-1 px-1 sm:px-2" title="How hard it was, from 1 (very easy) to 10 (nothing left)">EFFORT<span className="hidden sm:inline"> (1-10)</span></th>
                        <th className="py-1 px-1 sm:px-2 text-center">DONE</th>
                        <th className="py-1 px-1"><span className="sr-only">Delete</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-kaizen-border/40">
                      {ex.sets.map((set, setIndex) => (
                        <tr key={setIndex} className={`hover:bg-kaizen-surface-hover/50 ${set.completed ? 'opacity-90' : ''}`}>
                          <td className="py-1.5 px-1 sm:px-2 font-bold text-kaizen-muted">
                            {set.setNumber}
                          </td>
                          <td className="py-1.5 px-1 sm:px-2">
                            <input
                              type="number"
                              step="0.5"
                              value={set.weightKg}
                              onChange={(e) => handleSetChange(exIndex, setIndex, 'weightKg', parseFloat(e.target.value) || 0)}
                              min="0"
                              max="1000"
                              inputMode="decimal"
                              aria-label={`Weight in kg, set ${set.setNumber} of ${ex.exerciseName}`}
                              className="w-14 sm:w-20 bg-kaizen-bg border border-kaizen-border rounded px-1.5 sm:px-2 py-2 text-kaizen-text focus:border-kaizen-primary outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1 sm:px-2">
                            <input
                              type="number"
                              value={set.reps}
                              onChange={(e) => handleSetChange(exIndex, setIndex, 'reps', parseInt(e.target.value, 10) || 0)}
                              min="0"
                              max="1000"
                              inputMode="numeric"
                              aria-label={`${isTimed(ex) ? 'Seconds' : 'Repetitions'}, set ${set.setNumber} of ${ex.exerciseName}`}
                              className="w-14 sm:w-16 bg-kaizen-bg border border-kaizen-border rounded px-1.5 sm:px-2 py-2 text-kaizen-text focus:border-kaizen-primary outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-1 sm:px-2">
                            <input
                              type="number"
                              min="1"
                              max="10"
                              step="0.5"
                              value={set.rpe ?? ''}
                              onChange={(e) => handleSetChange(exIndex, setIndex, 'rpe', parseFloat(e.target.value) || undefined)}
                              aria-label={`Effort from 1 to 10, set ${set.setNumber} of ${ex.exerciseName}`}
                              className="w-11 sm:w-14 bg-kaizen-bg border border-kaizen-border rounded px-1.5 sm:px-2 py-2 text-kaizen-text focus:border-kaizen-primary outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-0 sm:px-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleSetChange(exIndex, setIndex, 'completed', !set.completed)}
                              aria-pressed={set.completed}
                              aria-label={`Set ${set.setNumber} of ${ex.exerciseName} done`}
                              className="w-11 h-11 inline-flex items-center justify-center rounded-control hover:bg-kaizen-surface-hover transition-colors"
                            >
                              {set.completed ? (
                                <CheckCircle2 className="w-6 h-6 text-kaizen-primary" />
                              ) : (
                                <Circle className="w-6 h-6 text-kaizen-subtle" />
                              )}
                            </button>
                          </td>
                          <td className="py-1.5 pl-2 pr-0 text-right">
                            <button
                              onClick={() => handleRemoveSet(exIndex, setIndex)}
                              className="w-10 h-11 inline-flex items-center justify-center text-kaizen-subtle hover:text-rose-400"
                              title="Delete set"
                              aria-label={`Delete set ${set.setNumber} of ${ex.exerciseName}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="pt-2 flex justify-between items-center text-xs font-mono">
                  <button
                    onClick={() => handleAddSet(exIndex)}
                    className="text-kaizen-primary hover:text-emerald-300 font-semibold inline-flex items-center gap-1 py-2 pr-3"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Set
                  </button>
                  <span className="text-kaizen-muted text-xs">
                    {describeTotals(sessionTotals([ex]))}
                  </span>
                </div>
              </div>
            ))
          )}

          {undo && (
            <div role="status" className="p-3 bg-kaizen-surface-elevated border border-kaizen-border rounded-control text-sm text-white flex items-center justify-between gap-3 sticky bottom-20 md:bottom-4 z-20 shadow-2xl">
              <span className="min-w-0 break-words">{undo.text}</span>
              <button type="button" className="font-semibold text-emerald-400 underline px-2 py-2 shrink-0" onClick={() => editExercises(undo.exercises)}>Undo</button>
            </div>
          )}

          {/* Session Notes & Duration */}
          <div className="p-4 bg-kaizen-surface border border-kaizen-border rounded-structural grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Session Duration (Minutes)"
              type="number"
              value={duration}
              min="0"
              max="1440"
              onChange={(e) => { setDuration(e.target.value); touched(); }}
              suffix="min"
            />
            <Input
              label="Session Notes / Performance Feeling"
              placeholder="e.g. Good pump, increased weight on dumbbell press"
              value={notes}
              maxLength={2000}
              onChange={(e) => { setNotes(e.target.value); touched(); }}
            />
          </div>
          {activeExercises.length > 0 && (
            <Button variant="primary" onClick={() => handleSaveWorkout()} disabled={isSaving} className="w-full font-semibold">
              {isSaving ? 'Saving...' : 'Save workout'}
            </Button>
          )}
        </div>

        {/* Exercise Directory & Add Custom Exercise */}
        <div className="lg:col-span-4 space-y-4">
          <Card
            title="Exercise Directory"
            subtitle="Add exercises to today's workout"
            action={
              <div className="flex items-center gap-1.5">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowCatalogModal(true)}
                  className="text-xs"
                >
                  <BookOpen className="w-3.5 h-3.5 mr-1" /> Library
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowNewExercise(!showNewExercise)}
                  className="text-xs"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> New
                </Button>
              </div>
            }
          >
            {showNewExercise && (
              <form onSubmit={handleCreateCustomExercise} className="p-3 mb-4 bg-kaizen-bg border border-kaizen-border rounded-control space-y-3">
                <Input
                  label="Exercise Name"
                  placeholder="e.g. Incline Dumbbell Press"
                  value={newExName}
                  onChange={(e) => setNewExName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-mono text-kaizen-muted uppercase">Target Muscle</label>
                    <select
                      value={newExMuscle}
                      onChange={(e) => setNewExMuscle(e.target.value as any)}
                      className="bg-kaizen-surface border border-kaizen-border rounded-control px-2 py-1.5 text-xs text-kaizen-text outline-none"
                    >
                      <option value="chest">Chest</option>
                      <option value="back">Back</option>
                      <option value="legs">Legs</option>
                      <option value="shoulders">Shoulders</option>
                      <option value="biceps">Biceps</option>
                      <option value="triceps">Triceps</option>
                      <option value="core">Core</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-mono text-kaizen-muted uppercase">Equipment</label>
                    <select
                      value={newExEquipment}
                      onChange={(e) => setNewExEquipment(e.target.value as any)}
                      className="bg-kaizen-surface border border-kaizen-border rounded-control px-2 py-1.5 text-xs text-kaizen-text outline-none"
                    >
                      <option value="dumbbell">Dumbbell</option>
                      <option value="barbell">Barbell</option>
                      <option value="bodyweight">Bodyweight</option>
                      <option value="band">Resistance Band</option>
                      <option value="cable">Cable</option>
                      <option value="machine">Machine</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowNewExercise(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm">
                    Create
                  </Button>
                </div>
              </form>
            )}

            {/* List of Available Exercises */}
            <label className="flex items-center gap-2 mb-3 text-xs text-kaizen-muted cursor-pointer">
              <input type="checkbox" checked={!showAllExercises} onChange={(e) => setShowAllExercises(!e.target.checked)} />
              Only what I can do with my equipment
            </label>
            <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1 divide-y divide-kaizen-border/30">
              {!catalogData ? (
                loadingCatalog
                  ? <LoadingState message="Loading exercises..." />
                  : <LoadFailed what="The exercise list" error={catalogError} onRetry={() => void refetchCatalog()} retrying={fetchingCatalog} />
              ) : directory.length === 0 ? (
                <div className="py-6 text-center text-xs text-kaizen-muted font-mono">
                  {exercisesCatalog.length === 0 ? 'No exercises in directory yet. Click "+ New" to add one.' : 'Nothing fits your equipment list. Untick the box above to see all exercises.'}
                </div>
              ) : (
                directory.map((ex) => (
                  <div key={ex._id} className="pt-2 flex items-center justify-between group">
                    <div>
                      <span className="text-xs font-medium text-kaizen-text block">{ex.name}</span>
                      <span className="text-xs font-mono text-kaizen-subtle uppercase">{ex.targetMuscle} • {ex.equipment}</span>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="text-xs px-3"
                      onClick={() => handleAddExerciseToSession(ex)}
                    >
                      <Plus className="w-3 h-3 mr-0.5" /> Add
                    </Button>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      <ExerciseCatalogModal
        isOpen={showCatalogModal}
        onClose={() => setShowCatalogModal(false)}
        onSelectExercise={(ex) => handleAddExerciseToSession(ex)}
      />

      <ExerciseVideoModal
        exercise={selectedVideoExercise}
        isOpen={isVideoModalOpen}
        onClose={() => {
          setIsVideoModalOpen(false);
          setSelectedVideoExercise(null);
        }}
        onAddToWorkout={(ex) => handleAddExerciseToSession(ex)}
      />
    </div>
  );
};
