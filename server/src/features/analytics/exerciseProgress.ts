import { isTimed } from '../workouts/workout.volume';

export interface ExerciseSession { date: string; sets: number; total: number; best: number; topWeightKg: number }
export interface ExerciseProgress {
  exerciseName: string;
  unit: 'reps' | 'seconds';
  sessions: ExerciseSession[]; // oldest first, one per day
  best: number; // most repetitions (or seconds) in one set
  bestDate: string;
  topWeightKg: number;
}

/**
 * How each exercise went over time, from ticked sets only. For training without weights the repetitions and seconds are the progress,
 * so they are reported on their own and not only as kilograms moved.
 */
export const buildExerciseProgress = (logs: Array<{ date: string; exercises: unknown }>, maxExercises = 30): ExerciseProgress[] => {
  const byName = new Map<string, ExerciseProgress>();
  for (const log of [...logs].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const ex of (Array.isArray(log.exercises) ? log.exercises : []) as any[]) {
      const name = String(ex?.exerciseName ?? '').trim();
      const done = (Array.isArray(ex?.sets) ? ex.sets : []).filter((s: any) => s?.completed && Number(s.reps) > 0);
      if (!name || done.length === 0) continue;
      const key = name.toLowerCase();
      const item = byName.get(key) ?? { exerciseName: name, unit: isTimed(ex) ? 'seconds' : 'reps', sessions: [], best: 0, bestDate: log.date, topWeightKg: 0 };
      byName.set(key, item);
      const values = done.map((s: any) => Number(s.reps));
      let session = item.sessions[item.sessions.length - 1];
      if (!session || session.date !== log.date) {
        session = { date: log.date, sets: 0, total: 0, best: 0, topWeightKg: 0 };
        item.sessions.push(session);
      }
      session.sets += done.length;
      session.total += values.reduce((a: number, b: number) => a + b, 0);
      session.best = Math.max(session.best, ...values);
      session.topWeightKg = Math.max(session.topWeightKg, ...done.map((s: any) => Number(s.weightKg) || 0));
      item.topWeightKg = Math.max(item.topWeightKg, session.topWeightKg);
      if (session.best > item.best) {
        item.best = session.best;
        item.bestDate = log.date;
      }
    }
  }
  return [...byName.values()].sort((a, b) => b.sessions.length - a.sessions.length || a.exerciseName.localeCompare(b.exerciseName)).slice(0, maxExercises);
};
