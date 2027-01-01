import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { useAddMealLog } from '../../services/mealService';
import { mealTypeAt } from '../../utils/clockTime';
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
  carbs?: number;
  fat?: number;
  everyday?: boolean;
}

// Deterministic suggestions that fit today's remaining calories and protein (no AI involved).
export const MealSuggestions: React.FC<{ date: string; refreshKey?: number }> = ({ date, refreshKey }) => {
  const { data, isLoading, error } = useRecommendations(date, refreshKey);
  const items: Suggestion[] = Array.isArray(data) ? data.slice(0, 4) : [];
  const add = useAddMealLog();
  const [notice, setNotice] = useState('');

  const addOne = async (s: Suggestion) => {
    try {
      await add.mutateAsync({
        name: s.name, calories: s.calories, protein: s.protein, carbs: s.carbs ?? 0, fat: s.fat ?? 0,
        mealType: mealTypeAt(), time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), date,
      });
      setNotice(`${s.name} added.`);
    } catch (err) {
      setNotice(`${s.name} was not added: ${(err as Error).message || 'please try again'}`);
    }
  };

  return (
    <Card title="Ideas for what's left">
      {notice && <p role="status" className="mb-2 text-xs font-mono text-kaizen-muted">{notice}</p>}
      {isLoading ? (
        <p className="text-xs font-mono text-kaizen-muted">Loading suggestions...</p>
      ) : error || !data ? (
        <p className="text-xs text-kaizen-muted">Suggestions could not be loaded right now.</p>
      ) : items.length === 0 ? (
        <p className="text-xs font-mono text-kaizen-muted">Nothing fits the calories you have left.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((s) => (
            <li key={`${s.type}-${s.id}`} className="p-2.5 rounded-control border border-kaizen-border bg-kaizen-bg">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-sm text-kaizen-text">
                    {s.name} <span className="text-xs text-kaizen-subtle">({s.servingLabel})</span>
                  </span>
                  <span className="text-xs font-mono text-kaizen-muted">{round1(s.calories)} kcal, {round1(s.protein)} g protein</span>
                </div>
                <Button type="button" variant="secondary" size="sm" disabled={add.isPending} onClick={() => addOne(s)} aria-label={`Add ${s.name}`}>Add</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
