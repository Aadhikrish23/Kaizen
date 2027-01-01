import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useHabits } from '../../services/habitService';
import { HabitRow } from './HabitRow';

/** On the home page: what is due or already done on the shown day. */
export const TodayHabits: React.FC<{ date: string; onManage: () => void }> = ({ date, onManage }) => {
  const { data, isLoading, isError } = useHabits(date);
  const habits = data ?? [];
  const today = habits.filter((h) => h.due || h.done);

  return (
    <Card
      title="Habits"
      action={
        <Button variant="ghost" size="sm" onClick={onManage} className="text-emerald-400 hover:text-emerald-300">
          {habits.length ? 'All' : 'Add'} <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      }
    >
      {isLoading ? (
        <p className="text-xs text-kaizen-muted">Loading...</p>
      ) : isError ? (
        <p className="text-xs text-kaizen-muted">Habits could not be loaded.</p>
      ) : today.length === 0 ? (
        <p className="text-xs text-kaizen-muted">{habits.length ? 'Nothing due today.' : 'No habits yet. Add anything you want to keep doing.'}</p>
      ) : (
        <ul className="divide-y divide-kaizen-border/60">
          {today.map((h) => (
            <HabitRow key={h._id} habit={h} date={date} />
          ))}
        </ul>
      )}
    </Card>
  );
};
