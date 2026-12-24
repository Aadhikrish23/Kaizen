import { parseLocalDate, showDate } from '../../utils/date';
import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed, MayBeOutdated } from '../../components/ui/LoadFailed';
import {
  useSleepLog,
  useSleepHistory,
  useCircadianWindows,
  useSaveSleepLog,
  useDeleteSleepLog
} from '../../services/sleepService';
import {
  Moon,
  Sun,
  Sparkles,
  CheckCircle2,
  Trash2,
  ArrowRight,
  Info
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
  CartesianGrid
} from 'recharts';
import { useAuth } from '../../contexts/AuthContext';
import { useQueueItems } from '../../offline/online';
import { waitingFor } from '../../offline/pending';
import { daysBefore, lastSevenDays, minutesAsleep } from './week';

interface SleepTrackerProps {
  currentDate: string;
}

export const SleepTracker: React.FC<SleepTrackerProps> = ({ currentDate }) => {
  const { data: sleepLog, isLoading: isLogLoading, isFetching, error, refetch } = useSleepLog(currentDate);
  const { data: sleepHistory, isLoading: isHistoryLoading, isFetching: isHistoryFetching, error: historyError, refetch: refetchHistory } = useSleepHistory(daysBefore(currentDate, 6), currentDate);
  const { user } = useAuth();
  const queue = useQueueItems();
  // A night saved offline counts at once; it is marked until it has been sent
  const waitingNight = waitingFor(queue, user?.id, 'sleep', currentDate).pop();
  const waiting = waitingNight ? (waitingNight.body as { bedtime: string; wakeTime: string; quality?: number; notes?: string }) : null;
  const { mutateAsync: saveSleep, isPending: isSaving } = useSaveSleepLog();
  const { mutateAsync: deleteSleep, isPending: isDeleting } = useDeleteSleepLog();

  // Local form state
  const [bedtime, setBedtime] = useState('23:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [quality, setQuality] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [showMore, setShowMore] = useState(false);

  // Circadian planner state
  const [plannedWakeTime, setPlannedWakeTime] = useState('07:00');
  const { data: circadianWindows = [] } = useCircadianWindows(plannedWakeTime);

  // Sync form when sleepLog loads
  useEffect(() => {
    const night = waiting ?? sleepLog;
    if (night) {
      setBedtime(night.bedtime || '23:00');
      setWakeTime(night.wakeTime || '07:00');
      setQuality(night.quality || null);
      setNotes(night.notes || '');
    } else {
      setBedtime('23:00');
      setWakeTime('07:00');
      setQuality(null);
      setNotes('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleepLog, currentDate, waitingNight?.clientRequestId]);

  // Compute live duration & cycles from current inputs
  const liveDurationMinutes = minutesAsleep(bedtime, wakeTime);

  const liveHours = Math.floor(liveDurationMinutes / 60);
  const liveMinutes = liveDurationMinutes % 60;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveSleep({
        date: currentDate,
        bedtime,
        wakeTime,
        quality: quality ?? 0, // 0 = not rated
        notes
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      alert(`Sleep was not saved: ${(err as Error).message || 'please try again'}`);
    }
  };

  const handleDelete = async () => {
    if (!sleepLog?._id) return;
    if (window.confirm('Delete this sleep record?')) {
      try {
        await deleteSleep(sleepLog._id);
      } catch (err) {
        alert(`Sleep was not deleted: ${(err as Error).message || 'please try again'}`);
      }
    }
  };

  // Chart data preparation
  const chartData = useMemo(() => {
    if (!sleepHistory) return null;
    // Nights saved offline replace the ones the server knows
    const unsent = queue.filter((i) => i.kind === 'sleep' && i.status === 'pending' && i.userId === user?.id).map((i) => i.body as { date: string; bedtime: string; wakeTime: string })
      .map((b) => ({ date: b.date, durationMinutes: minutesAsleep(b.bedtime, b.wakeTime) })).reverse();
    return lastSevenDays(currentDate, [...unsent, ...sleepHistory])
      .map((d) => ({ ...d, day: parseLocalDate(d.date).toLocaleDateString('en-US', { weekday: 'short' }) }));
  }, [sleepHistory, queue, user?.id, currentDate]);
  const nights = chartData?.filter((d) => d.hours !== null).length ?? 0;

  if (isLogLoading) {
    return <LoadingState message="Loading your sleep..." />;
  }

  const loggedMinutes = sleepLog?.durationMinutes ?? 0;
  const sleepScore = sleepLog?.recoveryScore ?? 0;

  return (
    <div className="space-y-6 animate-fadeIn">
      {error && sleepLog !== undefined && <MayBeOutdated onRetry={() => void refetch()} />}
      {/* Summary: only for a night that was actually logged */}
      {waiting ? (
        <Card className="card-sheen shadow-subtle">
          <p role="status" className="text-sm text-kaizen-text">
            {Math.floor(minutesAsleep(waiting.bedtime, waiting.wakeTime) / 60)}h {minutesAsleep(waiting.bedtime, waiting.wakeTime) % 60}m of sleep saved on this device for {showDate(currentDate)}.
          </p>
          <p className="text-xs text-amber-200 mt-1">Waiting to be sent. It is sent when you are online again, then you also see your sleep score.</p>
        </Card>
      ) : sleepLog === undefined ? (
        <LoadFailed what="Your sleep of this day" error={error} onRetry={() => void refetch()} retrying={isFetching} />
      ) : sleepLog ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="card-sheen shadow-subtle">
            <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-wider">Sleep score</span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono text-white tracking-tight">{sleepScore}</span>
              <span className="text-xs font-mono text-kaizen-muted">/ 100</span>
            </div>
            <p className="mt-2 text-xs font-medium">
              {sleepScore >= 85 ? (
                <span className="text-emerald-400">Well rested</span>
              ) : sleepScore >= 70 ? (
                <span className="text-cyan-400">Good</span>
              ) : (
                <span className="text-amber-400">A bit short on sleep</span>
              )}
            </p>
          </Card>
          <Card className="card-sheen shadow-subtle">
            <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-wider">Hours slept</span>
            <div className="mt-2 text-3xl font-bold font-mono text-white">
              {Math.floor(loggedMinutes / 60)}h {loggedMinutes % 60}m
            </div>
            <p className="mt-2 text-xs font-mono text-kaizen-muted">Goal: about 8 hours</p>
          </Card>
          <Card className="card-sheen shadow-subtle">
            <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-wider">How you rated it</span>
            <div className="mt-2 flex items-baseline gap-2">
              {sleepLog.quality > 0 ? (
                <>
                  <span className="text-3xl font-bold font-mono text-emerald-400">{sleepLog.quality}</span>
                  <span className="text-xs font-mono text-kaizen-muted">/ 5</span>
                </>
              ) : (
                <span className="text-lg text-kaizen-muted">Not rated</span>
              )}
            </div>
            {!(sleepLog.quality > 0) && <p className="mt-2 text-xs text-kaizen-muted">The score counts only how long you slept.</p>}
          </Card>
        </div>
      ) : (
        <Card className="card-sheen shadow-subtle">
          <p className="text-sm text-kaizen-text">No sleep logged for {showDate(currentDate)} yet.</p>
          <p className="text-xs text-kaizen-muted mt-1">Add when you went to bed and when you woke up below.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols): Logger Form & Architecture */}
        <div className="lg:col-span-2 space-y-6">
          {/* Daily Sleep Log Card */}
          <Card
            title="Log sleep"
            subtitle={`Last night's sleep: when you went to bed and when you woke up on ${showDate(currentDate)}`}
            action={
              sleepLog && (
                <button
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="flex items-center gap-1.5 text-xs text-rose-400/80 hover:text-rose-400 p-1 rounded transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )
            }
          >
            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Bedtime */}
                <div className="p-3.5 rounded-xl bg-kaizen-bg border border-kaizen-border space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-indigo-300">
                    <Moon className="w-4 h-4 text-indigo-400" />
                    <span>Bedtime</span>
                  </div>
                  <Input
                    type="time"
                    value={bedtime}
                    onChange={e => setBedtime(e.target.value)}
                    className="bg-kaizen-card border-kaizen-border text-white text-lg font-mono"
                    required
                  />
                  <p className="text-xs text-kaizen-text-muted">When you went to bed</p>
                </div>

                {/* Wake Time */}
                <div className="p-3.5 rounded-xl bg-kaizen-bg border border-kaizen-border space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span>Wake-up time</span>
                  </div>
                  <Input
                    type="time"
                    value={wakeTime}
                    onChange={e => setWakeTime(e.target.value)}
                    className="bg-kaizen-card border-kaizen-border text-white text-lg font-mono"
                    required
                  />
                  <p className="text-xs text-kaizen-text-muted">When you woke up</p>
                </div>
              </div>

              {/* Sleep Quality Selector */}
              <div>
                <label className="block text-xs font-medium text-kaizen-text-secondary uppercase tracking-wider mb-2">
                  How well did you sleep? (optional)
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setQuality(quality === star ? null : star)}
                      aria-pressed={quality === star}
                      className={`py-2.5 px-3 rounded-lg border text-center transition-all ${
                        quality === star
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 font-semibold shadow-sm'
                          : 'bg-kaizen-bg border-kaizen-border text-kaizen-text-muted hover:border-kaizen-border/80 hover:text-kaizen-text-secondary'
                      }`}
                    >
                      <div className="text-sm font-mono">{star} ★</div>
                      <div className="text-xs mt-0.5">
                        {star === 5 ? 'Excellent' : star === 4 ? 'Great' : star === 3 ? 'Fair' : star === 2 ? 'Poor' : 'Awful'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label htmlFor="sleep-notes" className="block text-xs font-medium text-kaizen-text-secondary uppercase tracking-wider mb-1.5">
                  Notes (optional)
                </label>
                <Input
                  id="sleep-notes"
                  type="text"
                  placeholder="Anything that affected your sleep"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="bg-kaizen-bg border-kaizen-border text-xs text-white"
                />
              </div>

              {/* Live Preview Summary */}
              <div className="p-3.5 rounded-xl bg-indigo-950/20 border border-indigo-500/20 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Sparkles className="w-5 h-5 text-indigo-400" />
                  <div>
                    <div className="text-xs text-indigo-200 font-medium">
                      You will log: <span className="font-mono text-white font-bold">{liveHours}h {liveMinutes}m</span>
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isSaving}
                  className={`min-w-[140px] flex items-center justify-center gap-2 font-medium ${
                    saveSuccess
                      ? 'bg-emerald-600 hover:bg-emerald-600 text-white'
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                  }`}
                >
                  {saveSuccess ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Logged!
                    </>
                  ) : isSaving ? (
                    'Saving...'
                  ) : sleepLog ? (
                    'Update Sleep Log'
                  ) : (
                    'Save Sleep Log'
                  )}
                </Button>
              </div>
            </form>
          </Card>

          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            className="w-full text-xs font-mono text-kaizen-muted hover:text-white underline text-left"
          >
            {showMore ? 'Hide sleep stages and bedtime calculator' : 'More: sleep stages and bedtime calculator'}
          </button>

          {showMore && (
          <Card
            title="Sleep stages (estimated)"
            subtitle="A rough picture of light, deep and dream (REM) sleep. These are estimates from your bed and wake times, not measurements."
          >
            <div className="space-y-4">
              {/* Cycle blocks */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[1, 2, 3, 4, 5].map(idx => {
                  const targetMins = idx * 90;
                  const h = Math.floor(targetMins / 60);
                  const m = targetMins % 60;
                  const activeDuration = sleepLog ? sleepLog.durationMinutes : liveDurationMinutes;
                  const isCompleted = activeDuration >= targetMins;
                  const isCurrent = activeDuration >= targetMins - 90 && activeDuration < targetMins;

                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border text-center transition-all ${
                        isCompleted
                          ? 'bg-indigo-900/30 border-indigo-500/50 text-white'
                          : isCurrent
                          ? 'bg-amber-950/20 border-amber-500/40 text-amber-200 ring-1 ring-amber-500/30'
                          : 'bg-kaizen-bg/60 border-kaizen-border/50 text-kaizen-text-muted'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1 text-xs font-medium uppercase tracking-wider mb-1">
                        {isCompleted && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                        <span>Cycle {idx}</span>
                      </div>
                      <div className="text-sm font-mono font-semibold">
                        {h}h {m > 0 ? `${m}m` : ''}
                      </div>
                      <div className="text-xs text-kaizen-text-muted mt-1">
                        {idx <= 2 ? 'Deep/Physical' : idx === 3 ? 'Balanced' : 'REM/Cognitive'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Stage breakdown progress */}
              {sleepLog && (
                <div className="pt-2 space-y-2">
                  <div className="flex justify-between text-xs text-kaizen-text-secondary">
                    <span>Estimated stages</span>
                    <span className="font-mono">{sleepLog.durationMinutes} min total</span>
                  </div>
                  <div className="h-3 w-full bg-kaizen-bg rounded-full overflow-hidden flex border border-kaizen-border">
                    <div
                      style={{ width: `${(sleepLog.deepSleepMinutes / sleepLog.durationMinutes) * 100}%` }}
                      className="bg-indigo-500 h-full"
                      title={`Deep Sleep: ${sleepLog.deepSleepMinutes} min`}
                    />
                    <div
                      style={{ width: `${(sleepLog.remSleepMinutes / sleepLog.durationMinutes) * 100}%` }}
                      className="bg-purple-500 h-full"
                      title={`REM Sleep: ${sleepLog.remSleepMinutes} min`}
                    />
                    <div
                      style={{ width: `${(sleepLog.lightSleepMinutes / sleepLog.durationMinutes) * 100}%` }}
                      className="bg-sky-500 h-full"
                      title={`Light Sleep: ${sleepLog.lightSleepMinutes} min`}
                    />
                    <div
                      style={{ width: `${(sleepLog.awakeMinutes / sleepLog.durationMinutes) * 100}%` }}
                      className="bg-rose-500/50 h-full"
                      title={`Awake: ${sleepLog.awakeMinutes} min`}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs pt-1 text-kaizen-text-muted">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                      <span>Deep: <strong className="text-white font-mono">{sleepLog.deepSleepMinutes}m</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                      <span>REM: <strong className="text-white font-mono">{sleepLog.remSleepMinutes}m</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                      <span>Light: <strong className="text-white font-mono">{sleepLog.lightSleepMinutes}m</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500/50" />
                      <span>Awake: <strong className="text-white font-mono">{sleepLog.awakeMinutes}m</strong></span>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-lg bg-kaizen-bg border border-kaizen-border text-xs text-kaizen-text-secondary flex items-start gap-2.5">
                <Info className="w-4 h-4 text-indigo-400 mt-0.5 shrink-0" />
                <p>
                  Waking from deep sleep can cause <strong>sleep inertia</strong> (morning grogginess). 
                  Waking near the end of a cycle (roughly every 90 minutes, as an estimate) may reduce grogginess for some people; this is not a guarantee.
                </p>
              </div>
            </div>
          </Card>
          )}
        </div>

        {/* Right Column (1 Col): Circadian Bedtime Calculator & History Trend */}
        <div className="space-y-6">
          {showMore && (
          <Card
            title="When should I go to bed?"
            subtitle="Pick the time you want to wake up and see good times to go to bed. These are estimates."
          >
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-kaizen-text-secondary uppercase tracking-wider mb-1.5">
                  I want to wake up at
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    value={plannedWakeTime}
                    onChange={e => setPlannedWakeTime(e.target.value)}
                    className="bg-kaizen-bg border-kaizen-border text-white text-base font-mono"
                  />
                  <div className="text-xs text-kaizen-text-muted px-2 py-1 bg-white/5 rounded border border-white/5">
                    + 15 min to fall asleep
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {circadianWindows.map(window => (
                  <div
                    key={window.cycles}
                    className={`p-3 rounded-xl border transition-all ${
                      window.cycles === 5
                        ? 'bg-indigo-950/30 border-indigo-500/40 ring-1 ring-indigo-500/20'
                        : 'bg-kaizen-bg border-kaizen-border'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                        {window.cycles === 5 && <Sparkles className="w-3.5 h-3.5 text-indigo-400" />}
                        {window.label}
                      </span>
                      <span className="font-mono text-base font-bold text-indigo-300">
                        {window.bedtime}
                      </span>
                    </div>
                    <p className="text-xs text-kaizen-text-muted mt-1 leading-snug">{window.desc}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setBedtime(window.bedtime);
                        setWakeTime(plannedWakeTime);
                      }}
                      className="mt-2 text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1"
                    >
                      <span>Use this bedtime</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Card>
          )}

          {/* 7-Day Sleep Duration Trend */}
          <Card
            title="Last 7 days"
            subtitle={`Hours slept each night, against an 8 hour goal${chartData ? `. ${nights} of 7 nights logged` : ''}`}
          >
            {!chartData ? (
              isHistoryLoading
                ? <LoadingState message="Loading your nights..." />
                : <LoadFailed what="Your last 7 days" error={historyError} onRetry={() => void refetchHistory()} retrying={isHistoryFetching} />
            ) : nights > 0 ? (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#262A36" vertical={false} />
                    <XAxis dataKey="day" stroke="#6B7280" tick={{ fill: '#9CA3AF', fontSize: 11 }} />
                    <YAxis stroke="#6B7280" tick={{ fill: '#9CA3AF', fontSize: 11 }} domain={[0, (max: number) => Math.max(10, Math.ceil(max))]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141721',
                        borderColor: '#262A36',
                        borderRadius: '0.5rem',
                        fontSize: '12px'
                      }}
                      labelFormatter={(_, points) => (points?.[0]?.payload?.date ? showDate(points[0].payload.date) : '')}
                      formatter={(val: any) => [`${val} hrs`, 'Sleep Duration']}
                    />
                    <ReferenceLine y={8} stroke="#10B981" strokeDasharray="3 3" label={{ value: '8h Target', fill: '#10B981', fontSize: 10, position: 'right' }} />
                    <Bar dataKey="hours" fill="#6366F1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-kaizen-text-muted">
                No sleep logged in these 7 days.
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
