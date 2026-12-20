import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Today } from '../lib/types';

export const TODAY_KEY = ['today'] as const;

/** What the apps say about today: one answer for Today, Tasks and Apps. */
export function useToday() {
  const queryClient = useQueryClient();
  // Ask the apps again, not the server's copy of their last answer
  const again = useMutation({
    mutationFn: () => apiFetch<Today>('/v1/today?refresh=true'),
    onSuccess: (fresh) => queryClient.setQueryData(TODAY_KEY, fresh),
  });
  const today = useQuery({
    queryKey: TODAY_KEY,
    queryFn: () => apiFetch<Today>('/v1/today'),
    // The server keeps the apps' answers a minute; reading more often brings nothing new
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
  return { today, retry: () => again.mutate() };
}
