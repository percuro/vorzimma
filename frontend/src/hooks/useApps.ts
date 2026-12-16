import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { AccountKey } from '../lib/types';

export const APPS_KEY = ['apps'] as const;

/** The household's apps as this person sees them: for the dock and the keys in the profile. */
export function useApps() {
  return useQuery({
    queryKey: APPS_KEY,
    queryFn: () => apiFetch<AccountKey[]>('/v1/account/keys'),
    staleTime: 5 * 60_000,
  });
}
