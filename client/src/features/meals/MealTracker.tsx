import React, { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { LoadingState } from '../../components/ui/LoadingState';
import { LoadFailed, MayBeOutdated } from '../../components/ui/LoadFailed';
import { GeneralTargetsNote } from '../../components/ui/GeneralTargetsNote';
import { useMealLogs, useAddMealLog, useDeleteMealLog, useUpdateMealLog } from '../../services/mealService';
import { useCreateRecipe } from '../../services/recipeService';
import { useAuth } from '../../contexts/AuthContext';
import { DailyMeals, MealLog, FoodItem } from '../../types';
import { useQueueItems } from '../../offline/online';
import { waitingFor, withWaitingMeals } from '../../offline/pending';
import { mealTypeAt } from '../../utils/clockTime';
import { Trash2, Plus, Utensils, Sparkles, Pencil } from 'lucide-react';
import { FoodSearch } from '../../components/ui/FoodSearch';
import { scaleFood, defaultAmount, amountUnitLabel, resolveBasis, round1 } from '../../utils/nutrition';
import { RecipeList } from './RecipeList';
import { QuickAddByText } from './QuickAddByText';
import { MealSuggestions } from './MealSuggestions';
import { RecipeExplorerModal } from './RecipeExplorerModal';

interface MealTrackerProps {
  currentDate: string;
  onUpdate?: () => void;
}

export const MealTracker: React.FC<MealTrackerProps> = ({ currentDate, onUpdate }) => {
  const { user } = useAuth();
  const { data: rawData, isLoading, isFetching, error, refetch } = useMealLogs(currentDate);
  const { mutateAsync: addMealLog } = useAddMealLog();
  const { mutateAsync: deleteMealLog } = useDeleteMealLog(currentDate);
  const { mutateAsync: updateMealLog, isPending: isUpdating } = useUpdateMealLog(currentDate);
  const { mutateAsync: createRecipe } = useCreateRecipe();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string; calories: string; protein: string; carbs: string; fat: string; mealType: MealLog['mealType'] } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const failed = (err: unknown) => setNotice({ ok: false, text: `That was not saved: ${(err as Error).message || 'please try again'}` });
  const added = (what: string, result: unknown) =>
    setNotice({ ok: true, text: (result as { queued?: boolean })?.queued ? `${what} is kept on this device and will be sent when you are online again.` : `${what} added.` });

  const handleSaveRecipe = async () => {
    if (!name || !calories) {
      alert('Please enter a name and calories to save as a recipe.');
      return;
    }
    
    try {
      await createRecipe({
        name,
        description: 'Saved from meal tracker',
        ingredients: [{
          name,
          servingSize: '1 serving',
          quantity: 1,
          calories: Number(calories),
          protein: protein ? Number(protein) : 0,
          carbs: carbs ? Number(carbs) : 0,
          fat: fat ? Number(fat) : 0
        }]
      });
      alert('Recipe saved successfully!');
    } catch (err) {
      console.error(err);
      alert('Failed to save recipe.');
    }
  };

  // Meals added offline count at once; they are marked until they have been sent
  const data = withWaitingMeals<DailyMeals>(
    rawData || { date: currentDate, totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, meals: [] },
    waitingFor(useQueueItems(), user?.id, 'meal', currentDate)
  );

  // Without an answer from the server the day is unknown, not empty
  const unknown = !rawData;

  // Form State
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  // Selected database food + amount; macros below are derived from these and stay editable.
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [amount, setAmount] = useState('');
  const [mealType, setMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>(() => mealTypeAt());
  const [showRecipeExplorer, setShowRecipeExplorer] = useState(false);

  const calorieGoal = user?.calorieDailyTarget ?? 2000;
  const proteinGoal = user?.proteinDailyTargetG ?? 150;

  const handleLogFromRecipe = async (meal: { name: string; calories: number; protein: number; carbs: number; fat: number }) => {
    try {
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const result = await addMealLog({
        name: meal.name,
        calories: meal.calories,
        protein: meal.protein,
        carbs: meal.carbs,
        fat: meal.fat,
        mealType: mealTypeAt(now),
        time,
        date: currentDate,
      });
      added(meal.name, result);
      if (onUpdate) onUpdate();
    } catch (err) {
      failed(err);
    }
  };

  const applyScaled = (food: FoodItem, amt: number) => {
    const m = scaleFood(food, amt);
    setCalories(String(m.calories));
    setProtein(String(m.protein));
    setCarbs(String(m.carbs));
    setFat(String(m.fat));
  };

  const handleAmountChange = (value: string) => {
    setAmount(value);
    const n = Number(value);
    if (selectedFood && isFinite(n) && n > 0) applyScaled(selectedFood, n);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !calories) return;

    try {
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const result = await addMealLog({
        name: name.trim(),
        calories: Number(calories),
        protein: protein ? Number(protein) : 0,
        carbs: carbs ? Number(carbs) : 0,
        fat: fat ? Number(fat) : 0,
        mealType,
        time,
        date: currentDate
      });
      added(name.trim(), result);

      // Reset Form
      setName('');
      setCalories('');
      setProtein('');
      setCarbs('');
      setFat('');
      setSelectedFood(null);
      setAmount('');

      if (onUpdate) onUpdate();
    } catch (err) {
      failed(err);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMealLog(id);
      setDeletingId(null);
      setNotice({ ok: true, text: 'Meal deleted.' });
      if (onUpdate) onUpdate();
    } catch (err) {
      setNotice({ ok: false, text: `Couldn't delete that: ${(err as Error).message || 'please try again'}` });
    }
  };

  const startEditing = (meal: MealLog) => {
    setNotice(null);
    setDeletingId(null);
    setEditing({ id: meal._id, name: meal.name, calories: String(meal.calories), protein: String(meal.protein ?? 0), carbs: String(meal.carbs ?? 0), fat: String(meal.fat ?? 0), mealType: meal.mealType });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || isUpdating) return;
    try {
      await updateMealLog({
        id: editing.id,
        name: editing.name.trim(),
        calories: Number(editing.calories),
        protein: Number(editing.protein),
        carbs: Number(editing.carbs),
        fat: Number(editing.fat),
        mealType: editing.mealType,
      });
      setEditing(null);
      setNotice({ ok: true, text: 'Meal changed.' });
      if (onUpdate) onUpdate();
    } catch (err) {
      failed(err);
    }
  };

  const caloriePercent = Math.min(100, Math.round((data.totalCalories / calorieGoal) * 100));

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-kaizen-border">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-control bg-amber-400/10 border border-amber-400/20 flex items-center justify-center text-amber-400">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Nutrition & Energy Balance</h2>
              <p className="text-xs text-kaizen-muted font-mono">Calorie Budget: {calorieGoal} kcal / day • Protein Goal: {proteinGoal}g</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowRecipeExplorer(true)}
            className="text-xs flex items-center gap-1.5 text-amber-400 hover:text-amber-300 border-amber-400/30 hover:border-amber-400 shadow-sm"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Discover Recipes
          </Button>
          {!unknown && (
            <div className="text-xs font-mono px-3 py-1.5 bg-kaizen-surface border border-kaizen-border rounded-control text-amber-400 font-semibold shadow-subtle">
              {data.totalCalories > calorieGoal
                ? `+${round1(data.totalCalories - calorieGoal).toLocaleString()} kcal surplus`
                : `${round1(calorieGoal - data.totalCalories).toLocaleString()} kcal remaining`}
            </div>
          )}
        </div>
      </div>

      {error && !unknown && <MayBeOutdated onRetry={() => void refetch()} />}

      <GeneralTargetsNote about="Your calorie and protein goals are general ones" />

      {notice && (
        <div
          role={notice.ok ? 'status' : 'alert'}
          className={`p-3 text-xs font-mono rounded-control border break-words sticky top-16 md:top-2 z-20 bg-kaizen-surface ${notice.ok ? 'border-emerald-500/40 text-emerald-400' : 'border-rose-500/40 text-rose-400'}`}
        >
          {notice.text}
        </div>
      )}

      {/* Overview Stat Bar */}
      {unknown && (isLoading ? <LoadingState message="Loading meals..." /> : <LoadFailed what="Your meals of this day" error={error} onRetry={() => void refetch()} retrying={isFetching} />)}
      {!unknown && <div className="p-5 sm:p-6 bg-kaizen-surface border border-kaizen-border rounded-structural space-y-4 card-sheen shadow-subtle">
        {/* Calories */}
        <div>
          <div className="flex justify-between items-baseline mb-2">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono text-amber-400">
                {round1(data.totalCalories).toLocaleString()}
              </span>
              <span className="text-xs font-mono text-kaizen-muted">/ {calorieGoal} kcal ({caloriePercent}%)</span>
            </div>
            <span className="text-xs font-mono uppercase tracking-wider text-kaizen-subtle">Calories</span>
          </div>
          <div className="w-full h-2.5 bg-kaizen-bg rounded-full overflow-hidden border border-kaizen-border">
            <div
              className={`h-full transition-all duration-500 ${
                data.totalCalories > calorieGoal ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-amber-400'
              }`}
              style={{ width: `${caloriePercent}%` }}
            />
          </div>
        </div>
        {/* Protein */}
        <div>
          <div className="flex justify-between items-baseline mb-2">
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-bold font-mono text-emerald-400">{data.totalProtein}g</span>
              <span className="text-xs font-mono text-kaizen-muted">/ {proteinGoal}g ({Math.min(100, Math.round((data.totalProtein / proteinGoal) * 100))}%)</span>
            </div>
            <span className="text-xs font-mono uppercase tracking-wider text-kaizen-subtle">Protein</span>
          </div>
          <div className="w-full h-2 bg-kaizen-bg rounded-full overflow-hidden border border-kaizen-border">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.round((data.totalProtein / proteinGoal) * 100))}%` }}
            />
          </div>
        </div>
        {/* Carbs & Fat inline */}
        <div className="flex gap-4 text-xs font-mono text-kaizen-muted pt-2 border-t border-kaizen-border">
          <span className="bg-kaizen-bg px-2 py-0.5 rounded border border-kaizen-border">Carbohydrates: <strong className="text-white">{data.totalCarbs}g</strong></span>
          <span className="bg-kaizen-bg px-2 py-0.5 rounded border border-kaizen-border">Dietary Fat: <strong className="text-white">{data.totalFat}g</strong></span>
        </div>
      </div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Add Meal Form */}
        <div className="lg:col-span-5 space-y-6">
          <QuickAddByText currentDate={currentDate} onUpdate={onUpdate} />
          <Card title="Log Meal" subtitle="Enter meal details and estimated calories">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-kaizen-muted">Find Food or Enter Name</label>
                <FoodSearch 
                  onSelectFood={(food: FoodItem) => {
                    const startAmount = defaultAmount(food);
                    setSelectedFood(food);
                    setAmount(String(startAmount));
                    setName(food.name);
                    applyScaled(food, startAmount);
                  }} 
                  className="mb-2" 
                />
                <Input
                  placeholder="Or type manual meal name..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={200}
                  aria-label="Meal name"
                  required
                />
              </div>

              {selectedFood && (
                <div className="space-y-1">
                  <Input
                    label={`Amount (${amountUnitLabel(selectedFood)})`}
                    type="number"
                    min="0"
                    step="any"
                    value={amount}
                    onChange={(e) => handleAmountChange(e.target.value)}
                  />
                  <p className="text-xs font-mono text-kaizen-subtle">
                    {resolveBasis(selectedFood) === 'per_100g'
                      ? `Database values are per 100 ${selectedFood.servingUnit ?? 'g'}; macros below are scaled to this amount.`
                      : `Database values are per serving (${selectedFood.servingSize}); macros below are scaled to this many servings.`}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Calories"
                  type="number"
                  placeholder="e.g. 450"
                  suffix="kcal"
                  value={calories}
                  onChange={(e) => setCalories(e.target.value)}
                  min="0"
                  max="10000"
                  required
                />
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-kaizen-muted">Meal Type</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as any)}
                    className="bg-kaizen-surface border border-kaizen-border rounded-control px-3 py-2 text-sm text-kaizen-text focus:border-kaizen-primary outline-none"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                    <option value="snack">Snack</option>
                  </select>
                </div>
              </div>

              {/* Optional Macros */}
              <div className="pt-2 border-t border-kaizen-border/60">
                <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-wider block mb-2">
                  Macros (Optional)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <Input
                    placeholder="Prot"
                    suffix="g"
                    type="number"
                    value={protein}
                    onChange={(e) => setProtein(e.target.value)}
                    min="0"
                    max="1000"
                    aria-label="Protein in grams"
                  />
                  <Input
                    placeholder="Carb"
                    suffix="g"
                    type="number"
                    value={carbs}
                    onChange={(e) => setCarbs(e.target.value)}
                    min="0"
                    max="1000"
                    aria-label="Carbs in grams"
                  />
                  <Input
                    placeholder="Fat"
                    suffix="g"
                    type="number"
                    value={fat}
                    onChange={(e) => setFat(e.target.value)}
                    min="0"
                    max="1000"
                    aria-label="Fat in grams"
                  />
                </div>
              </div>

              <div className="flex gap-2 mt-4">
                <Button type="button" variant="secondary" size="md" className="flex-1" onClick={handleSaveRecipe}>
                  Save as Recipe
                </Button>
                <Button type="submit" variant="primary" size="md" className="flex-1">
                  <Plus className="w-4 h-4 mr-1" /> Log Meal
                </Button>
              </div>
            </form>
          </Card>
          <RecipeList currentDate={currentDate} />
          <MealSuggestions date={currentDate} refreshKey={data.meals.length} />
        </div>

        {/* Meal Logs List */}
        <div className="lg:col-span-7">
          <Card title="Today's Meals" subtitle={unknown ? undefined : `${data.meals.length} ${data.meals.length === 1 ? 'meal' : 'meals'} logged`}>
            {isLoading ? (
              <LoadingState message="Loading meals..." />
            ) : unknown && data.meals.length === 0 ? (
              <p className="py-6 text-center text-xs text-kaizen-muted">Not loaded. You can still add a meal.</p>
            ) : data.meals.length === 0 ? (
              <div className="py-8 text-center text-xs text-kaizen-muted border border-dashed border-kaizen-border rounded-control">
                <Utensils className="w-6 h-6 text-kaizen-subtle mx-auto mb-2 opacity-50" />
                No meals logged today yet.
              </div>
            ) : (
              <div className="divide-y divide-kaizen-border/60">
                {data.meals.map((meal: MealLog) => (editing?.id === meal._id ? (
                  <form key={meal._id} onSubmit={handleSaveEdit} className="py-3 space-y-3">
                    <Input label="Name" id={`edit-name-${meal._id}`} value={editing.name} maxLength={200} required onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {([['calories', 'Calories', '10000'], ['protein', 'Protein (g)', '1000'], ['carbs', 'Carbs (g)', '1000'], ['fat', 'Fat (g)', '1000']] as const).map(([field, label, max]) => (
                        <Input key={field} id={`edit-${field}-${meal._id}`} label={label} type="number" min="0" max={max} required value={editing[field]} onChange={(e) => setEditing({ ...editing, [field]: e.target.value })} />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editing.mealType}
                        onChange={(e) => setEditing({ ...editing, mealType: e.target.value as MealLog['mealType'] })}
                        aria-label="Meal type"
                        className="bg-kaizen-surface border border-kaizen-border rounded-control px-3 py-2 text-sm text-kaizen-text outline-none"
                      >
                        <option value="breakfast">Breakfast</option>
                        <option value="lunch">Lunch</option>
                        <option value="dinner">Dinner</option>
                        <option value="snack">Snack</option>
                      </select>
                      <Button type="submit" variant="primary" size="sm" disabled={isUpdating}>{isUpdating ? 'Saving...' : 'Save changes'}</Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <div key={meal._id} className="py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="space-y-1 min-w-0 flex-1 basis-40">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium text-sm text-kaizen-text min-w-0 [overflow-wrap:anywhere]">{meal.name}</span>
                        <Badge variant="amber" size="sm">
                          {meal.mealType}
                        </Badge>
                        <span className="text-xs font-mono text-kaizen-subtle">{meal.time}</span>
                      </div>
                      {(meal.protein || meal.carbs || meal.fat) ? (
                        <div className="text-xs font-mono text-kaizen-muted flex gap-2">
                          {meal.protein ? <span>P: {round1(meal.protein)}g</span> : null}
                          {meal.carbs ? <span>C: {round1(meal.carbs)}g</span> : null}
                          {meal.fat ? <span>F: {round1(meal.fat)}g</span> : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono font-bold text-sm text-kaizen-calories mr-1">
                        {round1(meal.calories)} kcal
                      </span>
                      {meal.waiting ? (
                        <span className="text-xs text-amber-300">waiting to be sent</span>
                      ) : deletingId === meal._id ? (
                        <>
                          <Button type="button" variant="danger" size="sm" onClick={() => handleDelete(meal._id)}>Delete</Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setDeletingId(null)}>Keep</Button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditing(meal)}
                            className="w-10 h-10 inline-flex items-center justify-center text-kaizen-subtle hover:text-white transition-colors"
                            title="Edit meal"
                            aria-label={`Edit ${meal.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(meal._id)}
                            className="w-10 h-10 inline-flex items-center justify-center text-kaizen-subtle hover:text-rose-400 transition-colors"
                            title="Delete meal"
                            aria-label={`Delete ${meal.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <RecipeExplorerModal
        isOpen={showRecipeExplorer}
        onClose={() => setShowRecipeExplorer(false)}
        onLogMeal={handleLogFromRecipe}
      />
    </div>
  );
};
