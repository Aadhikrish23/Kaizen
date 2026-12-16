/** Total volume of a workout: weight x reps over the completed sets (the old WorkoutLog pre-save hook). */
export const computeVolumeKg = (exercises: unknown): number => {
  let volume = 0;
  if (Array.isArray(exercises)) {
    for (const ex of exercises) {
      if (ex && Array.isArray(ex.sets)) {
        for (const s of ex.sets) {
          if (s && s.completed) volume += (Number(s.weightKg) || 0) * (Number(s.reps) || 0);
        }
      }
    }
  }
  return volume;
};
