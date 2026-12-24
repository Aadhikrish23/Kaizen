import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { MeasurementLog } from '../types';

export type MeasurementInput = { date: string } & Partial<Omit<MeasurementLog, '_id' | 'date'>>;

/** Every day with measurements, newest first. */
export const useMeasurements = () => {
  return useQuery({
    queryKey: ['measurements'],
    queryFn: async () => {
      return api.get<MeasurementLog[]>('/measurements');
    }
  });
};

export const useDeleteMeasurement = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/measurements/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['measurements'] }),
  });
};

export const useUpsertMeasurement = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (data: MeasurementInput) => {
      return api.post<MeasurementLog, MeasurementInput>('/measurements', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['measurements'] });
    }
  });
};
