import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient } from '../../api/client';
import { bodyProblem, dobProblem, lowestHealthyWeightKg, rangeProblem, weightLossProblem } from '../../utils/bodyChecks';
import { readSetup, removeSetup, writeSetup } from './draft';

interface FormData {
  name: string;
  dob: string;
  gender: 'male' | 'female' | 'other' | '';
  heightCm: string;
  currentWeightKg: string;
  targetWeightKg: string;
  goal: 'lose_weight' | 'gain_weight' | 'maintain_weight' | '';
  activityLevel: 'sedentary' | 'lightly_active' | 'moderately_active' | 'very_active' | 'extra_active' | '';
  calorieDailyTarget: string;
  proteinDailyTargetG: string;
  waterDailyTargetMl: string;
}

interface TdeeResult {
  tdee: number;
  recommendedCalories: number;
  recommendedProteinG: number;
  notice?: string | null;
}

const GOALS = [
  { id: 'lose_weight', label: 'Lose Weight', desc: 'Eat a little less than you burn' },
  { id: 'maintain_weight', label: 'Maintain Weight', desc: 'Stay at current weight, eat the calories you burn' },
  { id: 'gain_weight', label: 'Gain Weight', desc: 'Build muscle, eat a little more than you burn' },
] as const;

const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: 'Sedentary', desc: 'Little or no exercise, desk job' },
  { id: 'lightly_active', label: 'Lightly Active', desc: 'Light exercise 1-3 days/week' },
  { id: 'moderately_active', label: 'Moderately Active', desc: 'Moderate exercise 3-5 days/week' },
  { id: 'very_active', label: 'Very Active', desc: 'Hard exercise 6-7 days/week' },
  { id: 'extra_active', label: 'Extra Active', desc: 'Very hard exercise, physical job' },
] as const;

export const Onboarding: React.FC = () => {
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const [kept] = useState(() => readSetup(sessionStorage, user?.id, 5)); // what was answered before a reload
  const [step, setStep] = useState(kept?.step ?? 1);
  const [tdee, setTdee] = useState<TdeeResult | null>((kept?.tdee as TdeeResult | null) ?? null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState<FormData>({
    name: user?.name || '',
    dob: '',
    gender: '',
    heightCm: '',
    currentWeightKg: '',
    targetWeightKg: '',
    goal: '',
    activityLevel: '',
    calorieDailyTarget: '',
    proteinDailyTargetG: '',
    waterDailyTargetMl: '2500',
    ...kept?.form,
  });

  React.useEffect(() => {
    if (!user?.onboardingComplete) writeSetup(sessionStorage, user?.id, { step, form: { ...form }, tdee });
  }, [user?.id, user?.onboardingComplete, step, form, tdee]);

  const set = (field: keyof FormData, value: string) => {
    setError('');
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const height = Number(form.heightCm);
  const weight = Number(form.currentWeightKg);
  const problems = {
    dob: dobProblem(form.dob),
    heightCm: rangeProblem('heightCm', form.heightCm),
    currentWeightKg: rangeProblem('currentWeightKg', form.currentWeightKg) || (form.heightCm && !rangeProblem('heightCm', form.heightCm) ? bodyProblem(weight, height) : ''),
    targetWeightKg: rangeProblem('targetWeightKg', form.targetWeightKg),
    calorieDailyTarget: rangeProblem('calorieDailyTarget', form.calorieDailyTarget),
    proteinDailyTargetG: rangeProblem('proteinDailyTargetG', form.proteinDailyTargetG),
    waterDailyTargetMl: rangeProblem('waterDailyTargetMl', form.waterDailyTargetMl),
  };
  const noWeightLoss = weightLossProblem(weight, height, form.dob);
  const wantsChange = form.goal === 'lose_weight' || form.goal === 'gain_weight';
  const targetDirection =
    !form.targetWeightKg || problems.targetWeightKg ? ''
      : form.goal === 'gain_weight' && Number(form.targetWeightKg) <= weight ? `To gain weight, choose a target above ${weight} kg`
      : form.goal === 'lose_weight' && Number(form.targetWeightKg) >= weight ? `To lose weight, choose a target below ${weight} kg`
      : '';
  const lowest = height ? lowestHealthyWeightKg(height) : 0;

  const stepValid = () => {
    if (step === 1) return form.name.trim() && form.dob && !problems.dob && form.gender;
    if (step === 2) return form.heightCm && form.currentWeightKg && !problems.heightCm && !problems.currentWeightKg;
    if (step === 3) return form.goal && !(form.goal === 'lose_weight' && noWeightLoss) && (!wantsChange || (!problems.targetWeightKg && !targetDirection));
    if (step === 4) return form.activityLevel;
    if (step === 5) return form.calorieDailyTarget && form.proteinDailyTargetG && form.waterDailyTargetMl && !problems.calorieDailyTarget && !problems.proteinDailyTargetG && !problems.waterDailyTargetMl;
    return true;
  };

  const fetchTdee = async (activityLevel: string): Promise<boolean> => {
    try {
      const result = await apiClient.post('/profile/tdee', {
        dob: form.dob,
        gender: form.gender,
        heightCm: Number(form.heightCm),
        currentWeightKg: Number(form.currentWeightKg),
        activityLevel,
        goal: form.goal,
      }) as TdeeResult;
      setTdee(result);
      setForm((prev) => ({
        ...prev,
        calorieDailyTarget: String(result.recommendedCalories),
        proteinDailyTargetG: String(result.recommendedProteinG),
      }));
      return true;
    } catch (err) {
      const e = err as { status?: number; message?: string };
      // The server says what is wrong with an answer; without a connection the targets can still be typed by hand
      if (e.status === 400) {
        setError(e.message || 'Please check your answers.');
        return false;
      }
      return true;
    }
  };

  const handleNext = async () => {
    if (step === 4 && form.activityLevel) {
      if (!(await fetchTdee(form.activityLevel))) return;
    }
    setError('');
    setStep((s) => s + 1);
  };

  React.useEffect(() => {
    if (user?.name && !form.name) {
      setForm((prev) => ({ ...prev, name: user.name }));
    }
  }, [user]);

  const handleSkip = async () => {
    setIsLoading(true);
    try {
      await apiClient.patch('/profile', { onboardingComplete: true });
      removeSetup(sessionStorage, user?.id);
      updateUser({ onboardingComplete: true });
      navigate('/dashboard');
    } catch (err) {
      setError((err as Error).message || 'That did not work. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleComplete = async () => {
    setIsLoading(true);
    setError('');
    try {
      const payload = {
        dob: form.dob,
        gender: form.gender,
        heightCm: Number(form.heightCm),
        currentWeightKg: Number(form.currentWeightKg),
        goal: form.goal,
        ...(wantsChange && form.targetWeightKg ? { targetWeightKg: Number(form.targetWeightKg) } : {}),
        activityLevel: form.activityLevel,
        calorieDailyTarget: Number(form.calorieDailyTarget),
        proteinDailyTargetG: Number(form.proteinDailyTargetG),
        waterDailyTargetMl: Number(form.waterDailyTargetMl),
      };
      await apiClient.post('/profile/onboarding', payload);
      removeSetup(sessionStorage, user?.id);
      updateUser({ ...payload, onboardingComplete: true } as Parameters<typeof updateUser>[0]);
      navigate('/dashboard');
    } catch (err) {
      setError((err as Error).message || 'Failed to save your profile. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const SelectCard = ({
    label,
    desc,
    active,
    onClick,
  }: {
    label: string;
    desc: string;
    active: boolean;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left p-4 rounded-control border transition-all duration-150 ${
        active
          ? 'border-emerald-500/80 bg-emerald-500/15 text-white shadow-glow-emerald ring-1 ring-emerald-500/30'
          : 'border-kaizen-border bg-kaizen-bg/70 hover:border-kaizen-border/80 text-kaizen-muted hover:text-white hover:bg-kaizen-surface-hover/50'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-white">{label}</p>
          <p className="text-xs text-kaizen-muted mt-0.5">{desc}</p>
        </div>
        {active && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
      </div>
    </button>
  );

  return (
    <div className="min-h-screen bg-kaizen-bg flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/5 blur-3xl rounded-full pointer-events-none"></div>

      <div className="w-full max-w-lg relative z-10 space-y-6">
        {/* Header */}
        <div className="text-center relative">
          <button
            type="button"
            onClick={handleSkip}
            className="absolute right-0 top-1 text-xs font-mono text-kaizen-subtle hover:text-emerald-400 transition-colors"
          >
            Skip for now &rarr;
          </button>
          <div className="inline-flex items-center gap-2 mb-3">
            <div className="w-9 h-9 rounded-control bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-extrabold font-display text-base shadow-glow-emerald">
              KZ
            </div>
            <span className="font-display font-extrabold text-white text-xl tracking-wider">KAIZEN</span>
          </div>
          <h1 className="text-2xl font-display font-extrabold text-white tracking-tight">Tell us about you</h1>
          <p className="text-kaizen-muted text-xs font-mono mt-1">Step {step} of 5</p>
        </div>

        {/* Progress Bar */}
        <div className="w-full bg-kaizen-border rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-gradient-to-r from-emerald-500 to-emerald-400 h-full rounded-full transition-all duration-500 shadow-glow-emerald"
            style={{ width: `${(step / 5) * 100}%` }}
          />
        </div>

        {/* Card */}
        <div className="bg-kaizen-surface border border-kaizen-border rounded-structural p-6 sm:p-7 card-sheen shadow-subtle">
          {/* Step 1 — Personal */}
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-sm font-mono uppercase tracking-wider text-emerald-400 font-semibold">The basics</h2>
              <Input
                label="Full Name"
                type="text"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Your name"
              />
              <Input
                label="Date of Birth"
                type="date"
                value={form.dob}
                error={problems.dob}
                onChange={(e) => set('dob', e.target.value)}
              />
              <div>
                <label className="block text-xs font-mono text-kaizen-subtle mb-2 uppercase tracking-wider">Sex</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['male', 'female', 'other'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => set('gender', g)}
                      className={`py-2 text-xs font-mono font-semibold rounded-control border capitalize transition-all ${
                        form.gender === g
                          ? 'border-emerald-500/80 bg-emerald-500/15 text-emerald-300 shadow-sm'
                          : 'border-kaizen-border bg-kaizen-bg text-kaizen-muted hover:text-white'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step 2 — Body */}
          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-kaizen-text">Your Body</h2>
              <Input
                label="Height (cm)"
                type="number"
                value={form.heightCm}
                error={problems.heightCm}
                onChange={(e) => set('heightCm', e.target.value)}
                placeholder="e.g. 175"
              />
              <Input
                label="Current Weight (kg)"
                type="number"
                value={form.currentWeightKg}
                error={problems.currentWeightKg}
                onChange={(e) => set('currentWeightKg', e.target.value)}
                placeholder="e.g. 75.5"
              />
            </div>
          )}

          {/* Step 3 — Goal */}
          {step === 3 && (
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-kaizen-text">Your Goal</h2>
              {GOALS.map((g) => (
                <SelectCard
                  key={g.id}
                  label={g.label}
                  desc={g.desc}
                  active={form.goal === g.id}
                  onClick={() => set('goal', g.id)}
                />
              ))}
              {form.goal === 'lose_weight' && noWeightLoss && (
                <p role="alert" className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">{noWeightLoss}</p>
              )}
              {wantsChange && !(form.goal === 'lose_weight' && noWeightLoss) && (
                <div className="pt-2 space-y-1.5">
                  <Input
                    label="Target Weight (kg, optional)"
                    type="number"
                    value={form.targetWeightKg}
                    error={problems.targetWeightKg || targetDirection}
                    onChange={(e) => set('targetWeightKg', e.target.value)}
                    placeholder={form.goal === 'gain_weight' ? `e.g. ${Math.max(lowest, Math.round(weight + 3))}` : `e.g. ${Math.max(lowest, Math.round(weight - 3))}`}
                  />
                  <p className="text-xs text-kaizen-muted">For your height, a weight of {lowest} kg or more is outside the underweight range. You can change your target later.</p>
                </div>
              )}
            </div>
          )}

          {/* Step 4 — Activity Level */}
          {step === 4 && (
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-kaizen-text">Activity Level</h2>
              {ACTIVITY_LEVELS.map((a) => (
                <SelectCard
                  key={a.id}
                  label={a.label}
                  desc={a.desc}
                  active={form.activityLevel === a.id}
                  onClick={() => set('activityLevel', a.id)}
                />
              ))}
              {tdee && (
                <div className="mt-3 p-3 rounded-lg bg-kaizen-bg border border-kaizen-border">
                  <p className="text-xs text-kaizen-muted mb-1">Estimated calories you burn</p>
                  <p className="font-mono text-lg font-semibold text-emerald-400">{tdee.tdee.toLocaleString()} kcal burned per day</p>
                  <p className="font-mono text-sm text-kaizen-muted">{tdee.recommendedCalories.toLocaleString()} kcal recommended target</p>
                </div>
              )}
            </div>
          )}

          {/* Step 5 — Targets */}
          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-kaizen-text">Your Daily Targets</h2>
              {tdee && (
                <div className="p-3 rounded-lg bg-kaizen-bg border border-kaizen-border">
                  <p className="text-xs text-kaizen-muted">Calories you burn a day — <span className="font-mono text-kaizen-text">{tdee.tdee.toLocaleString()} kcal</span></p>
                </div>
              )}
              <Input
                label="Calorie Target (kcal/day)"
                type="number"
                value={form.calorieDailyTarget}
                error={problems.calorieDailyTarget}
                onChange={(e) => set('calorieDailyTarget', e.target.value)}
                placeholder="e.g. 2000"
              />
              <Input
                label="Protein Target (g/day)"
                type="number"
                value={form.proteinDailyTargetG}
                error={problems.proteinDailyTargetG}
                onChange={(e) => set('proteinDailyTargetG', e.target.value)}
                placeholder="e.g. 150"
              />
              <Input
                label="Water Target (ml/day)"
                type="number"
                value={form.waterDailyTargetMl}
                error={problems.waterDailyTargetMl}
                onChange={(e) => set('waterDailyTargetMl', e.target.value)}
                placeholder="e.g. 2500"
              />
              {tdee?.notice && <p className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-100">{tdee.notice}</p>}
            </div>
          )}

          {error && <p role="alert" className="mt-4 text-sm text-rose-400">{error}</p>}

          {/* Navigation */}
          <div className="flex items-center justify-between mt-6 pt-4 border-t border-kaizen-border">
            <Button
              variant="ghost"
              onClick={() => setStep((s) => s - 1)}
              disabled={step === 1}
              className="gap-1"
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </Button>
            {step < 5 ? (
              <Button
                variant="primary"
                onClick={handleNext}
                disabled={!stepValid()}
                className="gap-1"
              >
                Next <ChevronRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={handleComplete}
                disabled={!stepValid() || isLoading}
                className="gap-1"
              >
                {isLoading ? 'Saving...' : 'Complete Setup'} <Check className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
