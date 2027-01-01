import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { DailyWater } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { submitOrQueue } from '../offline/offlineQueue';

const getWaterLogs = async (date: string) => {
  return api.get<DailyWater>(`/water?date=${date}`);
};

const deleteWaterLog = async (id: string) => {
  return api.delete(`/water/${id}`);
};

export const useWaterLogs = (date: string) => {
  return useQuery({
    queryKey: ['waterLogs', date],
    queryFn: () => getWaterLogs(date),
  });
};

export const useAddWaterLog = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (data: { amount: number; time: string; date: string; bottleLeftMl?: number }) => submitOrQueue<unknown>(user?.id ?? '', 'water', '/water', data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['waterLogs', variables.date] });
      queryClient.invalidateQueries({ queryKey: ['summary', variables.date] });
    },
  });
};

export const useSaveBottle = (date: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bottle: { sizeMl: number; leftMl: number }) => api.put('/water/bottle', bottle),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['waterLogs', date] }),
  });
};

export const useDeleteWaterLog = (date: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteWaterLog,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waterLogs', date] });
      queryClient.invalidateQueries({ queryKey: ['summary', date] });
    },
  });
};
