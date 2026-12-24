import React from 'react';
import { Card } from '../../components/ui/Card';
import { round1 } from '../../utils/nutrition';
import { useRecommendations } from '../../services/aiService';

interface Suggestion {
  id: string;
  type: 'food' | 'recipe';
  name: string;
  servingLabel: string;
  calories: number;
  protein: number;
  reason: string;
  everyday?: boolean;
}

// Deterministic suggestions that fit today's remaining calories and protein (no AI involved).
export const MealSuggestions: React.FC<{ date: string; refreshKey?: number }> = ({ date, refreshKey }) => {
  const { data, isLoading, error } = useRecommendations(date, refreshKey);
  const items: Suggestion[] = Array.isArray(data) ? data : [];

  return (
    <Card title="Suggested for what's left today" subtitle={`${items.some((s) => s.everyday) ? 'Everyday foods without meat first, then other foods and your recipes.' : 'Foods and your recipes.'} All fit the calories you have left.`}>
      {isLoading ? (
        <p className="text-xs font-mono text-kaizen-muted">Loading suggestions...</p>
      ) : error || !data ? (
        <p className="text-xs text-kaizen-muted">Suggestions could not be loaded right now.</p>
      ) : items.length === 0 ? (
        <p className="text-xs font-mono text-kaizen-muted">No suggestions: nothing fits the calories you have left, or the food database is empty.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((s) => (
            <li key={`${s.type}-${s.id}`} className="p-2.5 rounded-control border border-kaizen-border bg-kaizen-bg">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-kaizen-text">
                  {s.name} <span className="text-xs text-kaizen-subtle">({s.servingLabel}{s.type === 'recipe' ? ', recipe' : ''})</span>
                  {s.everyday && <span className="ml-1.5 text-xs text-emerald-300 border border-emerald-500/30 rounded px-1.5 py-0.5 whitespace-nowrap">everyday food</span>}
                </span>
                <span className="text-xs font-mono text-kaizen-muted">{round1(s.calories)} kcal | {round1(s.protein)} g protein</span>
              </div>
              <p className="text-xs text-kaizen-subtle mt-1">{s.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
