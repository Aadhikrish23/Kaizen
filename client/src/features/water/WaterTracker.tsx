import React, { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed, MayBeOutdated } from '../../components/ui/LoadFailed';
import { GeneralTargetsNote } from '../../components/ui/GeneralTargetsNote';
import { useWaterLogs, useAddWaterLog, useDeleteWaterLog } from '../../services/waterService';
import { useAuth } from '../../contexts/AuthContext';
import { WaterLog } from '../../types';
import { clockTime24 } from '../../utils/clockTime';
import { useQueueItems } from '../../offline/online';
import { waitingFor } from '../../offline/pending';
import { Droplets, Trash2, Plus } from 'lucide-react';

interface WaterTrackerProps {
  currentDate: string;
  onUpdate?: () => void;
}

export const WaterTracker: React.FC<WaterTrackerProps> = ({ currentDate, onUpdate }) => {
  const [customAmount, setCustomAmount] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const { user } = useAuth();

  const goal = user?.waterDailyTargetMl ?? 2500;

  const { data, isLoading, isFetching, error, refetch } = useWaterLogs(currentDate);
  const { mutateAsync: addWaterLog } = useAddWaterLog();
  const { mutateAsync: deleteWaterLog } = useDeleteWaterLog(currentDate);

  const logs: WaterLog[] = (data as any)?.logs || [];
  const unknown = !data; // no answer from the server: the day is unknown, not empty
  // Entries added offline count at once; they are marked until they have been sent
  const waiting = waitingFor(useQueueItems(), user?.id, 'water', currentDate);
  const totalAmount: number = ((data as any)?.totalAmount || 0) + waiting.reduce((sum, i) => sum + Number(i.body.amount ?? 0), 0);

  const handleAddWater = async (amount: number) => {
    try {
      const result = await addWaterLog({ amount, time: clockTime24(), date: currentDate });
      const queued = !!(result as { queued?: boolean } | null)?.queued;
      setNotice({ ok: true, text: queued ? `Added ${amount} ml. It is kept on this device and will be sent when you are online again.` : `Added ${amount} ml` });
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
      setNotice({ ok: false, text: `Couldn't save that: ${(err as Error).message || 'please try again'}` });
    }
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customAmount, 10);
    if (parsed > 0) {
      await handleAddWater(parsed);
      setCustomAmount('');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteWaterLog(id);
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
      setNotice({ ok: false, text: `Couldn't delete that: ${(err as Error).message || 'please try again'}` });
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-kaizen-border">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-control bg-cyan-400/10 border border-cyan-400/20 flex items-center justify-center text-cyan-400">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Water today</h2>
              <p className="text-xs text-kaizen-muted font-mono">Daily goal: {goal} ml</p>
            </div>
          </div>
        </div>
        {!unknown && (
          <div className="text-xs font-mono px-3 py-1.5 bg-kaizen-surface border border-kaizen-border rounded-control text-cyan-400 font-semibold shadow-subtle">
            {totalAmount >= goal ? 'Goal reached' : `${Math.round(goal - totalAmount)} ml to go`}
          </div>
        )}
      </div>

      {error && !unknown && <MayBeOutdated onRetry={() => void refetch()} />}

      <GeneralTargetsNote about="Your water goal is a general one" />

      {notice && (
        <div
          role="status"
          className={`p-3 text-xs font-mono rounded-control border ${notice.ok ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-rose-500/10 border-rose-500/20 text-rose-400'}`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Visual Progress Meter */}
        {unknown && (
          <div className="md:col-span-5">
            {isLoading ? <LoadingState message="Loading your water..." /> : <LoadFailed what="Your water of this day" error={error} onRetry={() => void refetch()} retrying={isFetching} />}
          </div>
        )}
        {!unknown && <div className="md:col-span-5 flex flex-col items-center justify-center p-6 sm:p-8 bg-kaizen-surface border border-kaizen-border rounded-structural card-sheen shadow-subtle">
          <ProgressRing
            value={totalAmount}
            max={goal}
            size={190}
            strokeWidth={12}
            colorClass="text-cyan-400"
            label="Current"
            unit="ml"
          />
          <div className="mt-5 text-center">
            <span className="text-3xl font-bold font-mono tracking-tight text-white">
              {totalAmount.toLocaleString()}
            </span>
            <span className="text-sm font-mono text-kaizen-muted"> / {goal.toLocaleString()} ml</span>
            <span className="block text-xs font-mono text-cyan-400 mt-1 uppercase tracking-wider">
              {Math.round((totalAmount / goal) * 100)}% of your daily goal
            </span>
          </div>
        </div>}

        {/* Quick Log Controls & Custom Input */}
        <div className="md:col-span-7 flex flex-col gap-5">
          <Card title="Log water" subtitle="Pick an amount or type your own (ml)">
            <div className="grid grid-cols-3 gap-3 mb-4">
              <Button
                variant="secondary"
                size="md"
                className="flex-col py-3.5 border-kaizen-border hover:border-cyan-400/50 group bg-kaizen-bg/60"
                onClick={() => handleAddWater(250)}
              >
                <Droplets className="w-5 h-5 text-cyan-400 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="font-mono font-bold text-xs text-white">+250 ml</span>
                <span className="text-xs font-mono text-kaizen-subtle uppercase">Standard Cup</span>
              </Button>

              <Button
                variant="secondary"
                size="md"
                className="flex-col py-3.5 border-kaizen-border hover:border-cyan-400/50 group bg-kaizen-bg/60"
                onClick={() => handleAddWater(500)}
              >
                <Droplets className="w-5 h-5 text-cyan-400 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="font-mono font-bold text-xs text-white">+500 ml</span>
                <span className="text-xs font-mono text-kaizen-subtle uppercase">Sports Bottle</span>
              </Button>

              <Button
                variant="secondary"
                size="md"
                className="flex-col py-3.5 border-kaizen-border hover:border-cyan-400/50 group bg-kaizen-bg/60"
                onClick={() => handleAddWater(750)}
              >
                <Droplets className="w-5 h-5 text-cyan-400 mb-1.5 group-hover:scale-110 transition-transform" />
                <span className="font-mono font-bold text-xs text-white">+750 ml</span>
                <span className="text-xs font-mono text-kaizen-subtle uppercase">Hydration Flask</span>
              </Button>
            </div>

            <form onSubmit={handleCustomSubmit} className="flex gap-2">
              <Input
                type="number"
                min="10"
                max="5000"
                placeholder="Enter custom milliliters..."
                suffix="ml"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="primary" size="md" className="shrink-0 font-semibold px-5">
                <Plus className="w-4 h-4 mr-1" /> Log Water
              </Button>
            </form>
          </Card>

          {/* Today's History Log */}
          <Card title="Intake Timeline" subtitle={unknown ? undefined : `${logs.length + waiting.length} logged entries recorded today`}>
            {isLoading ? (
              <LoadingState message="Loading logs..." />
            ) : unknown && waiting.length === 0 ? (
              <p className="py-6 text-center text-xs text-kaizen-muted">Not loaded. You can still log water.</p>
            ) : logs.length + waiting.length === 0 ? (
              <div className="py-8 text-center text-xs text-kaizen-muted border border-dashed border-kaizen-border rounded-control">
                No hydration intake logged for this date.
              </div>
            ) : (
              <div className="divide-y divide-kaizen-border/60 max-h-48 overflow-y-auto pr-1">
                {waiting.slice().reverse().map((item) => (
                  <div key={item.clientRequestId} className="py-2.5 flex items-center gap-2.5 text-xs font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                    <span className="font-bold text-white">+{Number(item.body.amount)} ml</span>
                    <span className="text-kaizen-subtle">{String(item.body.time ?? '')}</span>
                    <span className="text-amber-300">waiting to be sent</span>
                  </div>
                ))}
                {logs.slice().reverse().map((item) => (
                  <div key={item._id} className="py-2.5 flex items-center justify-between group">
                    <div className="flex items-center gap-2.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-sm"></span>
                      <span className="font-mono font-bold text-xs text-white">
                        +{item.amount} ml
                      </span>
                      <span className="text-xs font-mono text-kaizen-subtle">
                        {item.time}
                      </span>
                    </div>
                    <button
                      onClick={() => handleDelete(item._id)}
                      className="text-kaizen-subtle hover:text-rose-400 p-2.5 transition-colors"
                      title="Delete log"
                      aria-label={`Delete ${item.amount} ml`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
