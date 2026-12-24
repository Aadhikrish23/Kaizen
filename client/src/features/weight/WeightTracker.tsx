import { localDateString, parseLocalDate } from '../../utils/date';
import React, { useState, useEffect, useMemo } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed, MayBeOutdated } from '../../components/ui/LoadFailed';
import { PleaseCheck } from '../../components/ui/PleaseCheck';
import { bmiOf, nearestWeighIn, UNDERWEIGHT_BMI, weightJumpQuestion } from '../../utils/bodyChecks';
import { useWeightLogs, useWeightHistory, useAddWeightLog, useDeleteWeightLog } from '../../services/weightService';
import { useAuth } from '../../contexts/AuthContext';
import { WeightLog } from '../../types';
import { ArrowUpRight, ArrowDownRight, Minus, Trash2, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MeasurementTracker } from './MeasurementTracker';
import { GoalProgressCard } from './GoalProgressCard';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface WeightTrackerProps {
  currentDate: string;
}

export const WeightTracker: React.FC<WeightTrackerProps> = ({ currentDate }) => {
  const { user, updateUser } = useAuth();
  const { data: todayLogRaw, isLoading: isTodayLoading } = useWeightLogs(currentDate);
  const todayLog = todayLogRaw as unknown as WeightLog | null;
  const { data: historyData, isLoading: isHistoryLoading, isFetching, error, refetch } = useWeightHistory();
  const { mutateAsync: addWeightLog } = useAddWeightLog();

  const { mutateAsync: deleteWeightLog, isPending: isDeleting } = useDeleteWeightLog();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [question, setQuestion] = useState('');
  const today = localDateString();

  const [weightInput, setWeightInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [activeTab, setActiveTab] = useState<'weight' | 'measurements'>('weight');

  const targetWeight = user?.targetWeightKg ?? null; // never a made-up one
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const history: WeightLog[] = Array.isArray(historyData) ? historyData : [];
  const isLoading = isTodayLoading || isHistoryLoading;

  useEffect(() => {
    if (todayLog) {
      setWeightInput(todayLog.weight.toString());
      setNotesInput(todayLog.notes || '');
    } else {
      setWeightInput('');
      setNotesInput('');
    }
  }, [todayLog, currentDate]);

  useEffect(() => {
    setNotice(null);
    setQuestion('');
  }, [currentDate]);

  const save = async (confirmed: boolean) => {
    const val = parseFloat(weightInput);
    if (!val || val <= 0) return;
    const before = nearestWeighIn(sortedHistory, currentDate) ?? (user?.currentWeightKg && sortedHistory.length === 0 ? { weight: user.currentWeightKg } : null);
    const doubt = confirmed ? '' : weightJumpQuestion(val, currentDate, before);
    setQuestion(doubt);
    if (doubt) {
      setNotice(null);
      return;
    }

    try {
      const result = await addWeightLog({ weight: val, date: currentDate, notes: notesInput } as any);
      if (!history.some((h) => h.date > currentDate && h.date <= today)) updateUser({ currentWeightKg: val }); // the newest weigh-in is the current weight
      setNotice({ ok: true, text: (result as { queued?: boolean } | null)?.queued ? 'Kept on this device. It will be sent when you are online again.' : 'Weight saved.' });
    } catch (err) {
      setNotice({ ok: false, text: `Not saved: ${(err as Error).message || 'please try again'}` });
    }
  };

  const handleDelete = async (log: WeightLog) => {
    try {
      const answer = await deleteWeightLog(log._id);
      setDeletingId(null);
      if (answer?.deleted) updateUser({ currentWeightKg: answer.deleted.currentWeightKg ?? undefined });
      setNotice({ ok: true, text: `Weigh-in of ${log.date} deleted.` });
    } catch (err) {
      setNotice({ ok: false, text: `Not deleted: ${(err as Error).message || 'please try again'}` });
    }
  };

  // An entry dated in the future (older versions accepted those) is no current weight; it is only listed, so that it can be deleted
  const sortedHistory = useMemo(() => {
    return history.filter((h) => h.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  }, [history, today]);
  const listed = useMemo(() => [...history].sort((a, b) => b.date.localeCompare(a.date)), [history]);

  const chartData = useMemo(() => {
    return sortedHistory.map(log => {
      const d = parseLocalDate(log.date);
      return {
        ...log,
        displayDate: `${d.getMonth()+1}/${d.getDate()}`
      };
    });
  }, [sortedHistory]);

  const latestWeight = sortedHistory.length > 0 ? sortedHistory[sortedHistory.length - 1].weight : null;
  const previousWeight = sortedHistory.length > 1 ? sortedHistory[sortedHistory.length - 2].weight : null;
  const bmi = bmiOf(latestWeight ?? 0, user?.heightCm ?? 0);
  const underweight = bmi !== null && bmi < UNDERWEIGHT_BMI;
  // Losing more is never good news for someone underweight, whatever goal is stored
  const wanted = underweight || user?.goal === 'gain_weight' ? 1 : user?.goal === 'lose_weight' ? -1 : 0;
  const delta = (latestWeight && previousWeight) ? (latestWeight - previousWeight).toFixed(1) : null;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-kaizen-border">
        <div>
          <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Body</h2>
          <p className="text-xs text-kaizen-muted mt-0.5 font-mono">Your weight and body measurements</p>
        </div>
        <div className="flex bg-kaizen-surface p-1 rounded-control border border-kaizen-border shadow-subtle">
          <button
            onClick={() => setActiveTab('weight')}
            className={`px-3.5 py-1.5 text-xs font-mono font-semibold rounded-control transition-all ${
              activeTab === 'weight'
                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40 shadow-sm'
                : 'text-kaizen-muted hover:text-white'
            }`}
          >
            Scale Weight
          </button>
          <button
            onClick={() => setActiveTab('measurements')}
            className={`px-3.5 py-1.5 text-xs font-mono font-semibold rounded-control transition-all ${
              activeTab === 'measurements'
                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40 shadow-sm'
                : 'text-kaizen-muted hover:text-white'
            }`}
          >
            Measurements
          </button>
        </div>
      </div>

      {historyData && error && <MayBeOutdated onRetry={() => void refetch()} />}

      {activeTab === 'weight' && <GoalProgressCard />}

      {activeTab === 'weight' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 flex flex-col gap-6">
            <Card title="Daily Weigh-In" subtitle={targetWeight ? `Target Goal: ${targetWeight} kg` : 'No target weight set'} className="card-sheen shadow-subtle">
              <form onSubmit={(e) => { e.preventDefault(); void save(false); }} className="space-y-4">
                <div>
                  <div className="flex items-baseline gap-2 mb-4 justify-center">
                    <Input
                      type="number"
                      placeholder="0.0"
                      value={weightInput}
                      onChange={(e) => { setWeightInput(e.target.value); setQuestion(''); }}
                      className="text-center text-3xl font-bold font-mono py-6 border-2 focus:border-violet-500/80 focus:ring-violet-500/30 text-white"
                      step="0.01"
                      min="20"
                      max="500"
                      required
                    />
                    <span className="text-kaizen-muted font-mono font-bold text-lg">kg</span>
                  </div>
                  <Input
                    label="Notes (Optional)"
                    placeholder="e.g. Fasted morning weight"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                  />
                </div>
                {question ? (
                  <PleaseCheck messages={[question]} onConfirm={() => void save(true)} onChange={() => setQuestion('')} />
                ) : (
                  <Button type="submit" variant="primary" size="lg" className="w-full font-semibold shadow-glow-emerald">
                    Save Weight
                  </Button>
                )}
                {notice && <p role={notice.ok ? 'status' : 'alert'} className={`text-xs ${notice.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{notice.text}</p>}
              </form>
            </Card>

            <Card className="p-5 card-sheen shadow-subtle">
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-mono font-semibold text-kaizen-subtle uppercase tracking-wider">Latest weight</span>
                <TrendingUp className="w-4 h-4 text-violet-400" />
              </div>
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-mono text-kaizen-muted mb-1">Current Scale Weight</div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-bold font-mono text-white">{latestWeight ? `${latestWeight} kg` : '--'}</span>
                    {delta && (
                      <span className={`text-xs font-mono px-2 py-0.5 rounded flex items-center ${
                        parseFloat(delta) * wanted > 0
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : parseFloat(delta) * wanted < 0
                          ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          : 'bg-kaizen-bg text-kaizen-muted border border-kaizen-border'
                      }`}>
                        {parseFloat(delta) < 0 ? <ArrowDownRight className="w-3 h-3 mr-0.5" /> : parseFloat(delta) > 0 ? <ArrowUpRight className="w-3 h-3 mr-0.5" /> : <Minus className="w-3 h-3 mr-0.5" />}
                        {Math.abs(parseFloat(delta))} kg
                      </span>
                    )}
                  </div>
                </div>
                <div className="pt-4 border-t border-kaizen-border">
                  <div className="text-xs font-mono text-kaizen-muted mb-1">{targetWeight ? `Distance to Target (${targetWeight} kg)` : 'Target weight'}</div>
                  <div className="text-xl font-bold font-mono text-violet-400">
                    {targetWeight === null
                      ? <Link to="/settings/profile" className="text-sm font-normal underline">Set a target in your profile</Link>
                      : latestWeight ? `${Math.abs(latestWeight - targetWeight).toFixed(1)} kg` : '--'}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-8 flex flex-col gap-6">
            <Card title="Weight over time" subtitle="Your weigh-ins" className="flex-1 card-sheen shadow-subtle">
              <div className="h-72 mt-4">
                {isLoading ? (
                  <LoadingState message="Loading chart..." />
                ) : !historyData ? (
                  <LoadFailed what="Your weigh-ins" error={error} onRetry={() => void refetch()} retrying={isFetching} />
                ) : chartData.length > 1 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#222A3C" vertical={false} />
                      <XAxis dataKey="displayDate" stroke="#717E93" fontSize={11} tickLine={false} axisLine={false} font-family="JetBrains Mono" />
                      <YAxis stroke="#717E93" fontSize={11} tickLine={false} axisLine={false} domain={['dataMin - 2', 'dataMax + 2']} font-family="JetBrains Mono" />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#131722', borderColor: '#222A3C', borderRadius: '8px', color: '#F1F3F7' }}
                        itemStyle={{ color: '#A78BFA' }}
                      />
                      <Line type="monotone" dataKey="weight" stroke="#8B5CF6" strokeWidth={3} dot={{ r: 4, fill: '#131722', strokeWidth: 2, stroke: '#8B5CF6' }} activeDot={{ r: 6, fill: '#8B5CF6' }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs font-mono text-kaizen-muted border border-dashed border-kaizen-border rounded-control">
                    Record at least 2 weigh-in logs to show your trend.
                  </div>
                )}
              </div>
            </Card>

            {listed.length > 0 && (
              <Card title="Your weigh-ins" subtitle="Newest first" className="card-sheen shadow-subtle">
                <ul className="divide-y divide-kaizen-border/60">
                  {listed.slice(0, showAll ? undefined : 7).map((log) => (
                    <li key={log._id} className="py-1.5 flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        <span className="font-mono text-kaizen-text">{log.date}</span>
                        {log.date > today && <span className="ml-2 text-xs text-amber-300">in the future, not counted</span>}
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <strong className="font-mono text-white mr-1">{log.weight} kg</strong>
                        {deletingId === log._id ? (
                          <>
                            <Button type="button" variant="danger" size="sm" disabled={isDeleting} onClick={() => void handleDelete(log)}>Delete</Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setDeletingId(null)}>Keep</Button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeletingId(log._id)}
                            aria-label={`Delete weigh-in of ${log.date}`}
                            className="w-10 h-10 inline-flex items-center justify-center text-kaizen-subtle hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                {listed.length > 7 && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${listed.length}`}</Button>
                )}
              </Card>
            )}
          </div>
        </div>
      ) : (
        <MeasurementTracker currentDate={currentDate} />
      )}
    </div>
  );
};
