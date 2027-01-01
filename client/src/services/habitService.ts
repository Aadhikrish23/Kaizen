import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export interface Habit {
  _id: string;
  name: string;
  perWeek: number;
  remindAt: string | null;
  week: boolean[]; // Monday first
  count: number;
  done: boolean;
  due: boolean;
}

export interface HabitInput {
  name: string;
  perWeek: number;
  remindAt: string | null;
}

export const useHabits = (date: string) =>
  useQuery<Habit[]>({ queryKey: ['habits', date], queryFn: async () => (await api.get<Habit[]>(`/habits?date=${date}`)) || [] });

/** Every change can move what is due, so the habit lists and the reminders are read again. */
const useHabitMutation = <T,>(mutationFn: (input: T) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['habits'] }),
        queryClient.invalidateQueries({ queryKey: ['reminders', 'due'] }),
      ]),
  });
};

export const useAddHabit = () => useHabitMutation((h: HabitInput) => api.post('/habits', h));
export const useDeleteHabit = () => useHabitMutation((id: string) => api.delete(`/habits/${id}`));
export const useSetHabitDone = () =>
  useHabitMutation(({ id, date, done }: { id: string; date: string; done: boolean }) => api.put(`/habits/${id}/done`, { date, done }));
