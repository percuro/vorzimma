import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { AccountKey } from '../lib/types';
import { AREA } from './useArea';

export const APPS_KEY = ['apps'] as const;

/** The household's apps as this person sees them: for the connections in the profile. */
export function useApps() {
  return useQuery({
    queryKey: APPS_KEY,
    queryFn: () => apiFetch<AccountKey[]>('/v1/account/keys'),
    staleTime: 5 * 60_000,
  });
}

/** Another key, or none any more: everything the apps said is read again. */
export function useKeyChanged() {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [APPS_KEY, ['today'], ['workouts'], ['days'], [AREA]]) void queryClient.invalidateQueries({ queryKey });
  };
}
