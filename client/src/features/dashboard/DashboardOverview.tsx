import { parseLocalDate } from '../../utils/date';
import React, { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed, MayBeOutdated } from '../../components/ui/LoadFailed';
import { GeneralTargetsNote } from '../../components/ui/GeneralTargetsNote';
import { useSummary } from '../../services/summaryService';
import { useAddWaterLog } from '../../services/waterService';
import { clockTime24 } from '../../utils/clockTime';
import { DailySummary } from '../../types';
import { Dumbbell, Utensils, Scale, Moon, ArrowRight, Activity, Zap } from 'lucide-react';
import { QuickWeighInModal } from '../weight/QuickWeighInModal';
import { AICoach } from './AICoach';
import { WeeklyInsightCard } from './WeeklyInsightCard';
import { GamificationCard } from './GamificationCard';
import { TodayHabits } from '../habits/TodayHabits';
import { useAuth } from '../../contexts/AuthContext';
import { useQueueItems } from '../../offline/online';
import { waitingFor, withWaitingMeals } from '../../offline/pending';
import { minutesAsleep } from '../sleep/week';
import { computeReadiness, READINESS_LABELS } from './readiness';

interface DashboardOverviewProps {
  currentDate: string;
  onNavigateTab: (tab: 'habits' | 'workouts' | 'meals' | 'water' | 'sleep' | 'weight' | 'analytics') => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ currentDate, onNavigateTab }) => {
  const [isWeighInOpen, setIsWeighInOpen] = useState(false);
  const { data, isLoading, isFetching, error, refetch } = useSummary(currentDate);
  const summary = data as unknown as DailySummary;

  const { user } = useAuth();
  const queue = useQueueItems();
  const addWater = useAddWaterLog();
  const [waterError, setWaterError] = useState('');
  const quickWater = async (amount: number) => {
    setWaterError('');
    try {
      await addWater.mutateAsync({ amount, time: clockTime24(), date: currentDate });
    } catch (err) {
      setWaterError(`Couldn't save that: ${(err as Error).message || 'please try again'}`);
    }
  };

  if (isLoading && !summary) {
    return <LoadingState message="Loading your day..." />;
  }
  if (!summary) {
    // Also when the request is only waiting for a connection: zeros here would look like an empty day
    return <LoadFailed what="Your day" error={error} onRetry={() => void refetch()} retrying={isFetching} />;
  }

  // What was added offline counts here too
  const nutrition = withWaitingMeals(summary.nutrition, waitingFor(queue, user?.id, 'meal', currentDate));
  const waitingWater = waitingFor(queue, user?.id, 'water', currentDate);
  const hydration = {
    ...summary.hydration,
    totalWater: summary.hydration.totalWater + waitingWater.reduce((sum, i) => sum + Number(i.body.amount ?? 0), 0),
  };
  const bodyMetrics = summary?.bodyMetrics;
  const strength = summary?.strength;
  const sleep = summary?.sleep;

  const waitingNight = waitingFor(queue, user?.id, 'sleep', currentDate).pop()?.body;
  const slept = waitingNight ? minutesAsleep(String(waitingNight.bedtime), String(waitingNight.wakeTime)) : sleep?.logged ? sleep.durationMinutes : null;
  const sleptText = slept === null ? null : `${Math.floor(slept / 60)}h ${slept % 60}m`;

  const readiness = computeReadiness({ nutrition, hydration, strength, sleep });

  // Training without weights has no kilograms to show: then the repetitions (or the seconds held) are the headline
  const kg = strength?.totalVolumeKg ?? 0;
  const reps = strength?.totalReps ?? 0;
  const seconds = strength?.totalSeconds ?? 0;
  const done = {
    big: (kg > 0 ? kg : reps > 0 ? reps : seconds).toLocaleString('en-US'),
    unit: kg > 0 ? 'kg total' : reps > 0 ? 'reps' : seconds > 0 ? 'seconds held' : 'reps',
    rest: [
      (strength?.completedSets ?? 0) > 0 && `${strength?.completedSets} sets`,
      kg > 0 && reps > 0 && `${reps} reps`,
      (kg > 0 || reps > 0) && seconds > 0 && `${seconds} s held`,
    ].filter(Boolean).map((x) => `, ${x}`).join(''),
  };

  const caloriePercent = Math.min(100, Math.round((nutrition.totalCalories / nutrition.calorieGoal) * 100));

  return (
    <div className="space-y-6 animate-fadeIn">
      <h2 className="text-2xl sm:text-3xl font-display font-extrabold tracking-tight text-white">
        {parseLocalDate(currentDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
      </h2>

      {error && <MayBeOutdated onRetry={() => void refetch()} />}

      {bodyMetrics?.notice && (
        <div role="note" className="p-3.5 bg-amber-500/10 border border-amber-500/30 text-amber-100 text-sm rounded-control">{bodyMetrics.notice}</div>
      )}

      <GeneralTargetsNote about="These targets are" />

      <TodayHabits date={currentDate} onManage={() => onNavigateTab('habits')} />

      {/* 6 Core Pillars Dashboard Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Pillar 1: Strength & Training */}
        <Card
          title="Workout"
          subtitle={strength?.splitName ?? undefined}
          action={
            <Button variant="ghost" size="sm" onClick={() => onNavigateTab('workouts')} className="text-rose-400 hover:text-rose-300">
              Open <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-2">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-mono font-bold text-rose-400">
                  {done.big}
                </span>
                <span className="text-xs font-mono text-kaizen-muted uppercase">{done.unit}</span>
              </div>
              <p className="text-xs text-kaizen-muted mt-1.5 font-mono flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-rose-400 inline-block"></span>
                {strength?.exercisesCount || 0}{(strength?.plannedExercisesCount ?? 0) > (strength?.exercisesCount ?? 0) ? ` of ${strength?.plannedExercisesCount}` : ''} exercises done{done.rest}
              </p>
            </div>
            <div className="w-12 h-12 rounded-control bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 shadow-sm">
              <Dumbbell className="w-6 h-6" />
            </div>
          </div>
        </Card>

        {/* Pillar 2: Nutrition & Energy */}
        <Card
          title="Food"
          action={
            <Button variant="ghost" size="sm" onClick={() => onNavigateTab('meals')} className="text-amber-400 hover:text-amber-300">
              Add <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-2">
            <div className="w-full mr-4">
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-3xl sm:text-4xl font-mono font-bold text-amber-400">
                  {nutrition.totalCalories.toLocaleString()}
                </span>
                <span className="text-xs font-mono text-kaizen-muted">/ {nutrition.calorieGoal} kcal</span>
              </div>
              <div className="w-full h-2 bg-kaizen-bg rounded-full overflow-hidden mb-2.5 border border-kaizen-border">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-amber-400 transition-all duration-500"
                  style={{ width: `${caloriePercent}%` }}
                />
              </div>
              <div className="flex gap-3 text-xs font-mono text-kaizen-muted">
                <span className="bg-kaizen-bg px-1.5 py-0.5 rounded border border-kaizen-border/80">P: <strong className="text-white">{nutrition.totalProtein}g</strong></span>
                <span className="bg-kaizen-bg px-1.5 py-0.5 rounded border border-kaizen-border/80">C: <strong className="text-white">{nutrition.totalCarbs}g</strong></span>
                <span className="bg-kaizen-bg px-1.5 py-0.5 rounded border border-kaizen-border/80">F: <strong className="text-white">{nutrition.totalFat}g</strong></span>
              </div>
            </div>
            <div className="w-12 h-12 shrink-0 rounded-control bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shadow-sm">
              <Utensils className="w-6 h-6" />
            </div>
          </div>
        </Card>

        {/* Pillar 3: Hydration Intake */}
        <Card
          title="Water"
          action={
            <Button variant="ghost" size="sm" onClick={() => onNavigateTab('water')} className="text-cyan-400 hover:text-cyan-300">
              Open <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-1">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-mono font-bold text-cyan-400">
                  {hydration.totalWater.toLocaleString()}
                </span>
                <span className="text-xs font-mono text-kaizen-muted">/ {hydration.waterGoal} ml</span>
              </div>
              <div className="flex gap-2 mt-2">
                {[250, 500].map((ml) => (
                  <Button key={ml} variant="secondary" size="sm" className="font-mono" disabled={addWater.isPending} onClick={() => quickWater(ml)}>
                    +{ml} ml
                  </Button>
                ))}
              </div>
              {waterError && <p role="alert" className="text-xs text-rose-400 mt-1.5">{waterError}</p>}
            </div>
            <ProgressRing
              value={hydration.totalWater}
              max={hydration.waterGoal}
              size={68}
              strokeWidth={6}
              colorClass="text-cyan-400"
            />
          </div>
        </Card>

        {/* Pillar 4: Sleep Cycle & Circadian Reset */}
        <Card
          title="Sleep"
          action={
            <Button variant="ghost" size="sm" onClick={() => onNavigateTab('sleep')} className="text-indigo-400 hover:text-indigo-300">
              Log <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-1">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-mono font-bold text-indigo-400">
                  {sleptText ?? '--'}
                </span>
              </div>
              <p className="text-xs text-kaizen-muted mt-1.5 font-mono flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  {waitingNight ? 'Waiting to be sent' : sleep?.logged
                    ? `Sleep score ${sleep.recoveryScore} of 100`
                    : 'Goal: about 8 hours'}
                </span>
              </p>
            </div>
            <div className="w-12 h-12 shrink-0 rounded-control bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-sm">
              <Moon className="w-6 h-6" />
            </div>
          </div>
        </Card>

        {/* Pillar 5: Scale Weight */}
        <Card
          title="Weight"
          subtitle={bodyMetrics?.targetWeight ? `Target Goal: ${bodyMetrics.targetWeight} kg` : undefined}
          action={
            <Button variant="ghost" size="sm" onClick={() => setIsWeighInOpen(true)} className="text-violet-400 hover:text-violet-300">
              Weigh-In <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-1">
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-mono font-bold text-violet-400">
                  {bodyMetrics?.weight ? bodyMetrics.weight.toFixed(1) : '--'}
                </span>
                <span className="text-xs font-mono text-kaizen-muted">kg</span>
              </div>
              <p className="text-xs text-kaizen-muted mt-1.5 font-mono flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-violet-400 inline-block"></span>
                {bodyMetrics?.weight ? 'Logged today' : 'Not logged today'}
              </p>
            </div>
            <div className="w-12 h-12 shrink-0 rounded-control bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 shadow-sm">
              <Scale className="w-6 h-6" />
            </div>
          </div>
        </Card>

        {/* Pillar 6: Kaizen Health Score */}
        <Card
          title="Readiness"
          action={
            <Button variant="ghost" size="sm" onClick={() => onNavigateTab('analytics')} className="text-emerald-400 hover:text-emerald-300">
              Charts <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          }
        >
          <div className="flex items-center justify-between py-1">
            <div>
              {readiness.status === 'ok' ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl sm:text-4xl font-mono font-bold text-emerald-400">{readiness.score}</span>
                    <span className="text-xs font-mono text-kaizen-muted">/ 100</span>
                  </div>
                  <p className="text-xs text-kaizen-muted mt-1.5 font-mono flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span>
                    {readiness.label} 
                  </p>
                  {readiness.missing.length > 0 && (
                    <p className="text-xs text-kaizen-subtle mt-1 font-mono">
                      Missing: {readiness.missing.map(c => READINESS_LABELS[c]).join(', ')}.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <span className="text-lg font-mono font-semibold text-kaizen-text">Not enough data</span>
                  <p className="text-xs text-kaizen-muted mt-1.5 font-mono">
                    Log {readiness.missing.map(c => READINESS_LABELS[c]).join(', ')} to get a score.
                  </p>
                </>
              )}
            </div>
            <div className="w-12 h-12 shrink-0 rounded-control bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-glow-emerald">
              <Activity className="w-6 h-6" />
            </div>
          </div>
        </Card>
      </div>
      
      {/* Level, streak and achievements */}
      <div className="w-full">
        <GamificationCard />
      </div>

      {/* Weekly insight (next to the advisor's daily insight) */}
      <div className="w-full">
        <WeeklyInsightCard />
      </div>

      {/* AI Coach Assistant */}
      <div className="w-full">
        <AICoach />
      </div>

      {/* Quick Weigh-In Modal */}
      <QuickWeighInModal
        isOpen={isWeighInOpen}
        onClose={() => setIsWeighInOpen(false)}
        defaultDate={currentDate}
      />
    </div>
  );
};
