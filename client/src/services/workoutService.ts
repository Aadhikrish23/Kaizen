import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { WorkoutLog, WorkoutSplitSchedule } from '../types';

export const useWorkoutLogs = (date: string) => {
  return useQuery({
    queryKey: ['workoutLogs', date],
    queryFn: () => api.get<WorkoutLog | WorkoutLog[] | null>(`/workouts?date=${date}`),
  });
};

/** The last ten saved days, newest first. */
export const useRecentWorkouts = () => {
  return useQuery({
    queryKey: ['workoutLogs', 'recent'],
    queryFn: () => api.get<WorkoutLog[]>('/workouts'),
  });
};

/** Ask once the plan is known: on a first visit the plan is only then being made, and the answer would say "rest". */
export const useSplitSchedule = (date: string, planIsKnown: boolean) => {
  return useQuery({
    enabled: planIsKnown,
    queryKey: ['splitSchedule', date],
    queryFn: () => api.get<WorkoutSplitSchedule>(`/workouts/split/schedule?date=${date}`),
  });
};

export const useAddWorkoutLog = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<WorkoutLog> & { baseUpdatedAt?: string | null }) => api.post<WorkoutLog>('/workouts', data),
    onSuccess: (saved, variables) => {
      queryClient.setQueryData(['workoutLogs', variables.date], saved);
      queryClient.invalidateQueries({ queryKey: ['workoutPlan'] }); // the next targets may have moved
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['summary', variables.date] });
    },
  });
};

export const useDeleteWorkoutLog = (date: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/workouts/${id}`),
    onSuccess: () => {
      queryClient.setQueryData(['workoutLogs', date], null);
      queryClient.invalidateQueries({ queryKey: ['workoutLogs', date] });
      queryClient.invalidateQueries({ queryKey: ['workoutPlan'] });
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      queryClient.invalidateQueries({ queryKey: ['summary', date] });
    },
  });
};
