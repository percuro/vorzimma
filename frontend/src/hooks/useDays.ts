import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Days } from '../lib/types';

/** What the apps and calendars say about the days from `start` to `end` (both included). */
export function useDays(start: string, end: string) {
  const queryClient = useQueryClient();
  const queryKey = ['days', start, end] as const;
  const path = `/v1/days?from=${start}&to=${end}`;
  // Ask the apps that failed again, not the server's copy of their last answer
  const again = useMutation({
    mutationFn: () => apiFetch<Days>(`${path}&refresh=true`),
    onSuccess: (fresh) => queryClient.setQueryData(queryKey, fresh),
  });
  const days = useQuery({ queryKey, queryFn: () => apiFetch<Days>(path), staleTime: 60_000 });
  return { days, retry: () => again.mutate() };
}
