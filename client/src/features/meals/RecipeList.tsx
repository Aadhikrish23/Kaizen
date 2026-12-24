import { round1 } from '../../utils/nutrition';
import { mealTypeAt } from '../../utils/clockTime';
import React from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { LoadingState } from '../../components/ui/LoadingState';
import { useRecipes, useDeleteRecipe } from '../../services/recipeService';
import { useAddMealLog } from '../../services/mealService';
import { Plus, Trash2, BookOpen } from 'lucide-react';

interface RecipeListProps {
  currentDate: string;
}

export const RecipeList: React.FC<RecipeListProps> = ({ currentDate }) => {
  const { data: recipes, isLoading, isFetching, error, refetch } = useRecipes();
  const { mutateAsync: addMealLog } = useAddMealLog();
  const { mutateAsync: deleteRecipe } = useDeleteRecipe();

  const handleLogRecipe = async (recipe: any) => {
    try {
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      await addMealLog({
        name: recipe.name,
        calories: recipe.totalCalories,
        protein: recipe.totalProtein,
        carbs: recipe.totalCarbs,
        fat: recipe.totalFat,
        mealType: mealTypeAt(now),
        time,
        date: currentDate
      });
      alert(`${recipe.name} logged successfully!`);
    } catch (err) {
      console.error(err);
      alert(`${recipe.name} was not added: ${(err as Error).message || 'please try again'}`);
    }
  };

  if (isLoading) return <LoadingState message="Loading recipes..." />;
  if (!recipes) return <LoadFailed what="Your saved recipes" error={error} onRetry={() => void refetch()} retrying={isFetching} />;

  return (
    <Card title="Saved Recipes" subtitle={`${recipes.length} recipes available`} className="mt-6">
      {recipes.length === 0 ? (
        <div className="py-6 text-center text-xs text-kaizen-muted border border-dashed border-kaizen-border rounded-control">
          <BookOpen className="w-5 h-5 text-kaizen-subtle mx-auto mb-2 opacity-50" />
          No saved recipes yet. Save a meal to create one!
        </div>
      ) : (
        <div className="divide-y divide-kaizen-border/60 max-h-60 overflow-y-auto pr-2">
          {recipes.map((recipe: any) => (
            <div key={recipe._id} className="py-3 flex items-center justify-between gap-2 group">
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere] text-sm font-medium text-kaizen-text">{recipe.name}</p>
                <div className="flex gap-2 mt-1 text-xs font-mono text-kaizen-muted">
                  <span className="text-kaizen-calories">{round1(recipe.totalCalories)} kcal</span>
                  <span>P: {recipe.totalProtein}g</span>
                  <span>C: {recipe.totalCarbs}g</span>
                  <span>F: {recipe.totalFat}g</span>
                </div>
              </div>
              <div className="flex items-center gap-2 opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                <Button variant="primary" size="sm" onClick={() => handleLogRecipe(recipe)}>
                  <Plus className="w-3.5 h-3.5" /> Log
                </Button>
                <button
                  onClick={() => { if (window.confirm(`Delete the recipe ${recipe.name}?`)) deleteRecipe(recipe._id).catch((err: Error) => alert(`The recipe was not deleted: ${err.message}`)); }}
                  aria-label={`Delete recipe ${recipe.name}`}
                  className="text-kaizen-subtle hover:text-rose-400 p-2.5 transition-colors"
                  title="Delete recipe"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
};
