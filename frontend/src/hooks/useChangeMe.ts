import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Me } from '../lib/types';
import { ME_KEY } from './useMe';

/** Changes what is sent of the person's own profile, and nothing else. */
export function useChangeMe(onSaved?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: Partial<Pick<Me, 'display_name' | 'locale' | 'backdrop' | 'hide_amounts'>>) =>
      apiFetch<Me>('/v1/auth/me', { method: 'PATCH', body: JSON.stringify(change) }),
    onSuccess: (updated, change) => {
      queryClient.setQueryData(ME_KEY, updated);
      // Some words in there come from the server in the person's language
      if ('locale' in change || 'display_name' in change) for (const key of ['today', 'days']) void queryClient.invalidateQueries({ queryKey: [key] });
      onSaved?.();
    },
  });
}
