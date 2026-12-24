import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Save, RefreshCw, Scale } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { PleaseCheck } from '../../components/ui/PleaseCheck';
import { listInWords, missingForTargets } from '../../utils/generalTargets';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient } from '../../api/client';
import { useQueryClient } from '@tanstack/react-query';
import { bmiOf, dobProblem, goalWarning, lowestHealthyWeightKg, rangeProblem, UNDERWEIGHT_BMI, unusualTargets, weightJumpQuestion, weightLossProblem } from '../../utils/bodyChecks';
import { localDateString } from '../../utils/date';
import { SecuritySettings } from './SecuritySettings';
import { QuickWeighInModal } from '../weight/QuickWeighInModal';
import { ReminderSettings } from '../reminders/ReminderSettings';

const GOALS = [
  { id: 'lose_weight', label: 'Lose Weight' },
  { id: 'maintain_weight', label: 'Maintain Weight' },
  { id: 'gain_weight', label: 'Gain Weight' },
] as const;

const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: 'Sedentary', desc: 'Little or no exercise' },
  { id: 'lightly_active', label: 'Lightly Active', desc: '1-3 days/week' },
  { id: 'moderately_active', label: 'Moderately Active', desc: '3-5 days/week' },
  { id: 'very_active', label: 'Very Active', desc: '6-7 days/week' },
  { id: 'extra_active', label: 'Extra Active', desc: 'Physical job + daily training' },
] as const;

export const ProfileSettings: React.FC = () => {
  const { user, updateUser } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [isComputingTdee, setIsComputingTdee] = useState(false);
  const [isWeighInOpen, setIsWeighInOpen] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [tdee, setTdee] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [questions, setQuestions] = useState<string[]>([]);
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    name: user?.name || '',
    dob: user?.dob ? user.dob.substring(0, 10) : '',
    gender: user?.gender || '',
    heightCm: user?.heightCm ? String(user.heightCm) : '',
    currentWeightKg: user?.currentWeightKg ? String(user.currentWeightKg) : '',
    targetWeightKg: user?.targetWeightKg ? String(user.targetWeightKg) : '',
    goal: user?.goal || '',
    targetDate: user?.targetDate ? user.targetDate.substring(0, 10) : '',
    activityLevel: user?.activityLevel || '',
    calorieDailyTarget: user?.calorieDailyTarget ? String(user.calorieDailyTarget) : '2000',
    proteinDailyTargetG: user?.proteinDailyTargetG ? String(user.proteinDailyTargetG) : '150',
    waterDailyTargetMl: user?.waterDailyTargetMl ? String(user.waterDailyTargetMl) : '2500',
  });

  const set = (field: string, value: string) => {
    setQuestions([]);
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const computeTdee = async (suggestTargets: boolean) => {
    if (!form.dob || !form.gender || !form.heightCm || !form.currentWeightKg || !form.activityLevel) return;
    setIsComputingTdee(true);
    try {
      const result = await apiClient.post('/profile/tdee', {
        dob: form.dob,
        gender: form.gender,
        heightCm: Number(form.heightCm),
        currentWeightKg: Number(form.currentWeightKg),
        activityLevel: form.activityLevel,
        goal: form.goal || undefined,
      }) as { tdee: number; recommendedCalories: number; recommendedProteinG: number; notice?: string | null };
      setTdee(result.tdee);
      setNotice(result.notice ?? null);
      if (suggestTargets) setForm((prev) => ({
        ...prev,
        calorieDailyTarget: String(result.recommendedCalories),
        proteinDailyTargetG: String(result.recommendedProteinG),
      }));
    } catch (err) {
      setTdee(null); // no number is better than one for other answers
      const e = err as { status?: number; message?: string };
      if (e.status === 400 && e.message) setError(e.message);
    } finally {
      setIsComputingTdee(false);
    }
  };

  // Suggest new targets when the goal or activity is changed here, not when the page opens: that would silently replace own targets
  const firstRun = useRef(form.activityLevel + form.goal);
  useEffect(() => {
    setError('');
    if (!form.activityLevel) return;
    const opened = firstRun.current === form.activityLevel + form.goal;
    if (!opened) firstRun.current = '';
    void computeTdee(!opened);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.activityLevel, form.goal]);

  const [weight, height, target] = [Number(form.currentWeightKg), Number(form.heightCm), Number(form.targetWeightKg)];
  const bmi = bmiOf(weight, height);
  const missing = missingForTargets({ dob: form.dob, gender: form.gender, heightCm: height, currentWeightKg: weight });
  // Eating less is only planned when it is known to be safe; the server asks for the same details on saving
  const detailsFirst = (what: string) => `Please add your ${listInWords(missing)} above first, so that Kaizen can work out ${what}.`;
  const lowCalories = !!form.calorieDailyTarget && !rangeProblem('calorieDailyTarget', form.calorieDailyTarget) && Number(form.calorieDailyTarget) < 1500 && Number(form.calorieDailyTarget) !== user?.calorieDailyTarget;
  const targetHint = target
    ? goalWarning(weight, target, form.targetDate, localDateString(), height)
    : bmi !== null && bmi < UNDERWEIGHT_BMI && !weightLossProblem(0, 0, form.dob) && !rangeProblem('heightCm', form.heightCm)
      ? `A healthy first target for your height is ${lowestHealthyWeightKg(height)} kg.`
      : '';

  /** Asked once, only about what is being changed now: allowed values that are usually a typing mistake. */
  const doubts = (): string[] => {
    const changed = (field: 'currentWeightKg' | 'targetWeightKg' | 'calorieDailyTarget') => !!form[field] && Number(form[field]) !== user?.[field];
    const dateChanged = form.targetDate !== (user?.targetDate?.substring(0, 10) ?? '');
    const targetsChanged = changed('targetWeightKg') || dateChanged || changed('currentWeightKg');
    const jump = changed('currentWeightKg') && user?.currentWeightKg ? weightJumpQuestion(weight, localDateString(), { weight: user.currentWeightKg }) : '';
    return [
      ...(jump ? [jump] : []),
      ...unusualTargets({
        currentWeightKg: weight,
        heightCm: height,
        targetWeightKg: targetsChanged ? target : 0,
        targetDate: form.targetDate,
        calorieDailyTarget: changed('calorieDailyTarget') ? Number(form.calorieDailyTarget) : 0,
        tdee,
      }, localDateString()),
    ];
  };

  const handleSave = async (confirmed: boolean) => {
    const open = confirmed ? [] : doubts();
    setQuestions(open);
    if (open.length > 0) {
      setError('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setIsSaving(true);
    setError('');
    setSuccess(false);
    try {
      const payload = {
        name: form.name,
        dob: form.dob || undefined,
        gender: form.gender || undefined,
        heightCm: form.heightCm ? Number(form.heightCm) : undefined,
        currentWeightKg: form.currentWeightKg ? Number(form.currentWeightKg) : undefined,
        targetWeightKg: form.targetWeightKg ? Number(form.targetWeightKg) : undefined,
        goal: form.goal || undefined,
        targetDate: form.targetDate || undefined,
        activityLevel: form.activityLevel || undefined,
        calorieDailyTarget: Number(form.calorieDailyTarget),
        proteinDailyTargetG: Number(form.proteinDailyTargetG),
        waterDailyTargetMl: Number(form.waterDailyTargetMl),
      };
      await apiClient.patch('/profile', payload);
      updateUser(payload as Parameters<typeof updateUser>[0]);
      for (const key of ['summary', 'goalProgress', 'goalHistory', 'weightLogs', 'weightHistory']) queryClient.invalidateQueries({ queryKey: [key] });
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      setError((err as Error).message || 'Failed to save profile. Please try again.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSaving(false);
    }
  };

  const SelectRow = ({
    options,
    value,
    field,
  }: {
    options: readonly { id: string; label: string; desc?: string }[];
    value: string;
    field: string;
  }) => (
    <div className="grid grid-cols-1 gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => set(field, o.id)}
          className={`text-left w-full px-4 py-3 rounded-lg border text-sm transition-all duration-150 ${
            value === o.id
              ? 'border-emerald-500 bg-emerald-500/10 text-kaizen-text'
              : 'border-kaizen-border bg-transparent text-kaizen-muted hover:text-kaizen-text'
          }`}
        >
          <span className="font-medium">{o.label}</span>
          {o.desc && <span className="text-kaizen-muted text-xs ml-2">— {o.desc}</span>}
        </button>
      ))}
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6 space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-kaizen-border">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link to="/dashboard" className="text-xs font-mono text-emerald-400 hover:underline">
              &larr; Return to Dashboard
            </Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-extrabold tracking-tight text-white">Your profile</h1>
          <p className="text-xs text-kaizen-muted font-mono">Your body details and daily targets</p>
        </div>

        <div className="flex items-center gap-2">
          {success && (
            <span className="text-xs font-mono text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2.5 py-1 rounded border border-emerald-500/20">
              Profile saved
            </span>
          )}
          <Button
            variant="primary"
            onClick={() => void handleSave(false)}
            disabled={isSaving}
            className="gap-2 font-semibold shadow-glow-emerald"
          >
            <Save className="w-4 h-4" /> {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-mono rounded-control">
          {error}
        </div>
      )}

      {questions.length > 0 && <PleaseCheck messages={questions} busy={isSaving} onConfirm={() => void handleSave(true)} onChange={() => setQuestions([])} />}

      {missing.length > 0 && (
        <p role="note" className="p-3.5 bg-sky-500/10 border border-sky-500/30 text-sky-100 text-sm rounded-control">
          Fill in your {listInWords(missing)}, then choose your activity level and goal below: Kaizen works out calorie and protein targets for you. Until then they are general ones.
        </p>
      )}

      {/* Personal Details */}
      <Card title="Personal Details" subtitle="Your name and date of birth" className="card-sheen shadow-subtle">
        <div className="space-y-4">
          <Input label="Full Name" type="text" value={form.name} onChange={(e) => set('name', e.target.value)} />
          <Input label="Date of Birth" type="date" value={form.dob} error={dobProblem(form.dob)} onChange={(e) => set('dob', e.target.value)} />
          <div>
            <label className="block text-xs font-mono text-kaizen-subtle mb-2 uppercase tracking-wider">Gender</label>
            <div className="grid grid-cols-3 gap-2.5">
              {(['male', 'female', 'other'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => set('gender', g)}
                  className={`py-2 text-xs font-mono font-semibold rounded-control border capitalize transition-all ${
                    form.gender === g
                      ? 'border-emerald-500/80 bg-emerald-500/15 text-emerald-300 shadow-sm'
                      : 'border-kaizen-border bg-kaizen-bg text-kaizen-muted hover:text-white hover:bg-kaizen-surface-hover/60'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Body and weight */}
      <Card 
        title="Body and weight"
        subtitle="Your height, your weight now and the weight you want to reach"
        className="card-sheen shadow-subtle"
        action={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsWeighInOpen(true)}
            className="flex items-center gap-1.5 text-xs font-mono border-violet-500/30 text-violet-300 hover:border-violet-400"
          >
            <Scale className="w-3.5 h-3.5 text-violet-400" />
            <span>Quick Weigh-In</span>
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Height (cm)" type="number" value={form.heightCm} error={rangeProblem('heightCm', form.heightCm)} onChange={(e) => set('heightCm', e.target.value)} placeholder="175" />
            <Input label="Current Weight (kg)" type="number" step="0.1" value={form.currentWeightKg} error={rangeProblem('currentWeightKg', form.currentWeightKg)} onChange={(e) => set('currentWeightKg', e.target.value)} placeholder="75.5" />
            <Input label="Target Weight (kg)" type="number" step="0.1" value={form.targetWeightKg} error={rangeProblem('targetWeightKg', form.targetWeightKg)} onChange={(e) => set('targetWeightKg', e.target.value)} placeholder="70.0" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="Target Date (future)" type="date" value={form.targetDate} onChange={(e) => set('targetDate', e.target.value)} />
          </div>
          {targetHint && <p role="note" className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">{targetHint}</p>}

          {form.heightCm && form.currentWeightKg && !rangeProblem('heightCm', form.heightCm) && !rangeProblem('currentWeightKg', form.currentWeightKg) && (
            <div className="p-3.5 rounded-control bg-kaizen-bg border border-kaizen-border flex items-center justify-between text-xs">
              <span className="font-mono text-kaizen-muted">Body mass index (BMI, weight for your height):</span>
              <span className="font-mono font-bold text-white">
                {(Number(form.currentWeightKg) / Math.pow(Number(form.heightCm) / 100, 2)).toFixed(1)}{' '}
                <span className="text-kaizen-muted font-normal">
                  {(() => {
                    const bmi = Number(form.currentWeightKg) / Math.pow(Number(form.heightCm) / 100, 2);
                    if (bmi < 18.5) return '(Underweight)';
                    if (bmi < 25) return '(Normal range)';
                    if (bmi < 30) return '(Overweight)';
                    return '(Obese)';
                  })()}
                </span>
              </span>
            </div>
          )}
        </div>
      </Card>

      {/* Primary Goal */}
      <Card title="Your main goal" subtitle="Decides whether you eat a little more or a little less than you burn" className="card-sheen shadow-subtle">
        <SelectRow options={GOALS} value={form.goal} field="goal" />
        {form.goal === 'lose_weight' && user?.goal !== 'lose_weight' && missing.length > 0 && <p role="alert" className="mt-3 p-3 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sm text-sky-100">{detailsFirst('a weight-loss plan that is safe for you')}</p>}
        {form.goal === 'lose_weight' && weightLossProblem(Number(form.currentWeightKg), Number(form.heightCm), form.dob) && (
          <p role="alert" className="mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">
            {weightLossProblem(Number(form.currentWeightKg), Number(form.heightCm), form.dob)}
          </p>
        )}
      </Card>

      {/* Activity Level */}
      <Card title="How active are you?" subtitle="Used to estimate the calories you burn" className="card-sheen shadow-subtle">
        <SelectRow options={ACTIVITY_LEVELS} value={form.activityLevel} field="activityLevel" />
        {tdee !== null && (
          <div className="mt-3.5 p-3.5 rounded-control bg-kaizen-bg border border-kaizen-border flex items-center gap-3">
            {isComputingTdee
              ? <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />
              : <span className="text-xs font-mono text-kaizen-muted">Estimated calories you burn a day: <strong className="text-emerald-400 font-bold">{tdee.toLocaleString()} kcal/day</strong></span>
            }
          </div>
        )}
      </Card>

      {/* Daily Targets */}
      <Card title="Daily food and water targets" subtitle="Worked out for you when your details are complete. You can change them." className="card-sheen shadow-subtle">
        {lowCalories && missing.length > 0 && <p role="alert" className="mb-4 p-3 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sm text-sky-100">{detailsFirst('whether less than 1500 kcal a day is enough for you')}</p>}
        {notice && <p className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">{notice}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Calorie Target (kcal)" type="number" value={form.calorieDailyTarget} error={rangeProblem('calorieDailyTarget', form.calorieDailyTarget)} onChange={(e) => set('calorieDailyTarget', e.target.value)} />
          <Input label="Protein Target (g)" type="number" value={form.proteinDailyTargetG} error={rangeProblem('proteinDailyTargetG', form.proteinDailyTargetG)} onChange={(e) => set('proteinDailyTargetG', e.target.value)} />
          <Input label="Water Target (ml)" type="number" value={form.waterDailyTargetMl} error={rangeProblem('waterDailyTargetMl', form.waterDailyTargetMl)} onChange={(e) => set('waterDailyTargetMl', e.target.value)} />
        </div>
      </Card>

      <ReminderSettings />

      <SecuritySettings />

      <div className="flex items-center justify-end gap-3 pt-2">
        <Button variant="primary" onClick={() => void handleSave(false)} disabled={isSaving} className="gap-2 px-6 font-semibold shadow-glow-emerald">
          <Save className="w-4 h-4" /> {isSaving ? 'Saving...' : 'Save Profile Changes'}
        </Button>
      </div>

      <QuickWeighInModal
        isOpen={isWeighInOpen}
        onClose={() => setIsWeighInOpen(false)}
      />
    </div>
  );
};
