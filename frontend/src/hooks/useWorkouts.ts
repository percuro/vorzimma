import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Workouts } from '../lib/types';

const KEY = ['workouts'] as const;

/** All workouts of the person, for the galaxy. */
export function useWorkouts() {
  const queryClient = useQueryClient();
  const again = useMutation({
    mutationFn: () => apiFetch<Workouts>('/v1/workouts?refresh=true'),
    onSuccess: (fresh) => queryClient.setQueryData(KEY, fresh),
  });
  // Years of workouts, of which at most one is new: not with every look at the page
  const workouts = useQuery({ queryKey: KEY, queryFn: () => apiFetch<Workouts>('/v1/workouts'), staleTime: 10 * 60_000 });
  return { workouts, retry: () => again.mutate() };
}
