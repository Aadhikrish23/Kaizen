import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Trophy } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { parseLocalDate } from '../../utils/date';
import { ExerciseProgress } from '../../types';

const shortDate = (date: string) => {
  const d = parseLocalDate(date);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** Repetitions or seconds per exercise over time, so training without weights shows progress too. */
export const ExerciseProgressCard: React.FC<{ progress: ExerciseProgress[] }> = ({ progress }) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const item = progress.find((p) => p.exerciseName === chosen) ?? progress[0];

  if (!item) {
    return (
      <Card title="Progress per exercise" subtitle="Repetitions, seconds and your best sets" className="card-sheen shadow-subtle">
        <p className="text-sm text-kaizen-muted py-4">Tick the sets you did and save a workout: your repetitions and best sets appear here.</p>
      </Card>
    );
  }

  const unit = item.unit === 'seconds' ? 's' : 'reps';
  const first = item.sessions[0];
  const last = item.sessions[item.sessions.length - 1];
  const chart = item.sessions.map((s) => ({ ...s, displayDate: shortDate(s.date) }));

  return (
    <Card title="Progress per exercise" subtitle="Repetitions, seconds and your best sets, from ticked sets only" className="card-sheen shadow-subtle">
      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Exercise">
        {progress.slice(0, 12).map((p) => (
          <button
            key={p.exerciseName}
            type="button"
            aria-pressed={p.exerciseName === item.exerciseName}
            onClick={() => setChosen(p.exerciseName)}
            className={`px-3 py-2 rounded-control text-xs border text-left ${
              p.exerciseName === item.exerciseName ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'bg-kaizen-bg border-kaizen-border text-kaizen-muted hover:text-white'
            }`}
          >
            {p.exerciseName}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-kaizen-text">
        <p className="flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-amber-400" /> Best set: <strong className="font-mono">{item.best} {unit}</strong>
          <span className="text-kaizen-muted">on {shortDate(item.bestDate)}</span>
        </p>
        <p>Last time: <strong className="font-mono">{last.total} {unit}</strong> <span className="text-kaizen-muted">in {last.sets} set{last.sets === 1 ? '' : 's'}</span></p>
        {item.sessions.length > 1 && (
          <p>First time shown here: <strong className="font-mono">{first.total} {unit}</strong></p>
        )}
        {item.topWeightKg > 0 && <p>Heaviest: <strong className="font-mono">{item.topWeightKg} kg</strong></p>}
      </div>

      {chart.length > 1 ? (
        <div className="h-56 mt-4">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#222A3C" vertical={false} />
              <XAxis dataKey="displayDate" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ backgroundColor: '#131722', borderColor: '#222A3C', borderRadius: '8px', color: '#F1F3F7' }} />
              <Line type="monotone" dataKey="total" name={`Total ${unit}`} stroke="#10B981" strokeWidth={3} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="best" name={`Best set (${unit})`} stroke="#F59E0B" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-xs text-kaizen-muted mt-3">After the next session with this exercise you will see a line here.</p>
      )}
    </Card>
  );
};
