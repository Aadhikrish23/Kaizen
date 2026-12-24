import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { WeightLog } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { submitOrQueue } from '../offline/offlineQueue';

export const useWeightLogs = (date: string) => {
  return useQuery({
    queryKey: ['weightLogs', date],
    queryFn: () => api.get<WeightLog | null>(`/weight?date=${date}`),
  });
};

export const useWeightHistory = () => {
  return useQuery({
    queryKey: ['weightHistory'],
    queryFn: () => api.get<WeightLog[]>('/weight/history'),
  });
};

export const useAddWeightLog = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (data: { weight: number; date: string }) => submitOrQueue<unknown>(user?.id ?? '', 'weight', '/weight', data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['weightLogs', variables.date] });
      queryClient.invalidateQueries({ queryKey: ['weightHistory'] });
      queryClient.invalidateQueries({ queryKey: ['goalProgress'] });
      queryClient.invalidateQueries({ queryKey: ['summary', variables.date] });
    },
  });
};

export const useDeleteWeightLog = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: WeightLog & { currentWeightKg: number | null } } | null>(`/weight/${id}`),
    onSuccess: () => {
      for (const key of ['weightLogs', 'weightHistory', 'summary', 'goalProgress', 'analytics']) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
};
