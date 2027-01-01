import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { useAddHabit, useDeleteHabit, useHabits } from '../../services/habitService';
import { HabitRow, howOften } from './HabitRow';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const field = 'bg-kaizen-surface border border-kaizen-border rounded-control px-3 py-2 text-sm text-kaizen-text outline-none focus:border-kaizen-primary';

export const HabitsPage: React.FC<{ currentDate: string }> = ({ currentDate }) => {
  const { data, isLoading, isFetching, error, refetch } = useHabits(currentDate);
  const add = useAddHabit();
  const remove = useDeleteHabit();
  const [name, setName] = useState('');
  const [perWeek, setPerWeek] = useState(3);
  const [remindAt, setRemindAt] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    add.mutate({ name: name.trim(), perWeek, remindAt: remindAt || null }, { onSuccess: () => { setName(''); setRemindAt(''); } });
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Habits</h2>

      <Card title="Add a habit">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 basis-48">
            <Input label="Habit" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Head bath" required />
          </div>
          <label className="flex flex-col gap-1.5 text-xs font-mono text-kaizen-muted uppercase tracking-wider">
            How often
            <select value={perWeek} onChange={(e) => setPerWeek(Number(e.target.value))} className={`${field} font-sans normal-case`}>
              {[7, 6, 5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{howOften(n)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-mono text-kaizen-muted uppercase tracking-wider">
            Remind at (optional)
            <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} style={{ colorScheme: 'dark' }} className={field} />
          </label>
          <Button type="submit" variant="primary" disabled={add.isPending || !name.trim()}>Add habit</Button>
        </form>
        {add.isError && <p role="alert" className="mt-2 text-xs text-rose-400">{(add.error as Error).message}</p>}
      </Card>

      {isLoading ? (
        <LoadingState message="Loading habits..." />
      ) : !data ? (
        <LoadFailed what="Your habits" error={error} onRetry={() => void refetch()} retrying={isFetching} />
      ) : data.length === 0 ? (
        <p className="text-sm text-kaizen-muted">No habits yet.</p>
      ) : (
        <Card title="This week">
          <ul className="divide-y divide-kaizen-border/60">
            {data.map((h) => (
              <HabitRow key={h._id} habit={h} date={currentDate}>
                <div className="hidden sm:flex gap-1" aria-hidden="true">
                  {h.week.map((done, i) => (
                    <span key={i} className={`w-6 h-6 rounded text-xs flex items-center justify-center ${done ? 'bg-emerald-500 text-kaizen-bg font-bold' : 'border border-kaizen-border text-kaizen-subtle'}`}>
                      {DAYS[i]}
                    </span>
                  ))}
                </div>
                {removing === h._id ? (
                  <>
                    <Button type="button" variant="danger" size="sm" onClick={() => remove.mutate(h._id)}>Delete</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRemoving(null)}>Keep</Button>
                  </>
                ) : (
                  <button type="button" onClick={() => setRemoving(h._id)} aria-label={`Delete ${h.name}`} className="p-2.5 text-kaizen-subtle hover:text-rose-400">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </HabitRow>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};
