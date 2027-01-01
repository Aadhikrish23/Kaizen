import React from 'react';
import { Check } from 'lucide-react';
import { Habit, useSetHabitDone } from '../../services/habitService';

export const howOften = (perWeek: number) => (perWeek === 7 ? 'every day' : perWeek === 1 ? 'once a week' : `${perWeek} times a week`);

/** One habit with its tick: one tap marks the day, another takes it back. */
export const HabitRow: React.FC<{ habit: Habit; date: string; children?: React.ReactNode }> = ({ habit, date, children }) => {
  const setDone = useSetHabitDone();
  return (
    <li className="flex items-center gap-3 py-3">
      <button
        type="button"
        aria-pressed={habit.done}
        aria-label={`${habit.name} done`}
        disabled={setDone.isPending}
        onClick={() => setDone.mutate({ id: habit._id, date, done: !habit.done })}
        className={`w-10 h-10 shrink-0 rounded-control border flex items-center justify-center transition-colors ${
          habit.done ? 'bg-emerald-500 border-emerald-500 text-kaizen-bg' : 'border-kaizen-muted/60 text-kaizen-subtle hover:border-emerald-500/60 hover:text-emerald-400'
        }`}
      >
        <Check className="w-5 h-5" />
      </button>
      <div className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-kaizen-text [overflow-wrap:anywhere]">
          {habit.name}
          {habit.due && <span className="ml-2 text-xs text-amber-300">Due today</span>}
        </span>
        <span className="text-xs text-kaizen-muted">
          {habit.count} of {habit.perWeek} this week{habit.remindAt ? `, reminder ${habit.remindAt}` : ''}
        </span>
        {setDone.isError && <span role="alert" className="block text-xs text-rose-400">Couldn't save that: {(setDone.error as Error).message}</span>}
      </div>
      {children}
    </li>
  );
};
