import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { AdminApp, AdminUser, AppState, InvitationRead } from '../lib/types';

/** Everything the administration shows; a change to one account may touch all of it. */
export const ADMIN_KEY = ['admin'] as const;
export const USERS_KEY = ['admin', 'users'] as const;
export const INVITATIONS_KEY = ['admin', 'invitations'] as const;
export const ADMIN_APPS_KEY = ['admin', 'apps'] as const;

export function useUsers() {
  return useQuery({ queryKey: USERS_KEY, queryFn: () => apiFetch<AdminUser[]>('/v1/admin/users') });
}

export function useInvitations() {
  return useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => apiFetch<InvitationRead[]>('/v1/admin/invitations') });
}

export function useAdminApps() {
  return useQuery({ queryKey: ADMIN_APPS_KEY, queryFn: () => apiFetch<AdminApp[]>('/v1/admin/apps') });
}

/** Whether each app answers. Asked after the list is there: the apps may take a moment. */
export function useAppStates(ready: boolean) {
  return useQuery({
    queryKey: [...ADMIN_APPS_KEY, 'state'],
    queryFn: () => apiFetch<AppState[]>('/v1/admin/apps/state'),
    enabled: ready,
    staleTime: 60_000,
  });
}

/**
 * After a change to an app: the answer goes into the list at once, so that the sheet that was open for it finds
 * it there; then everything that shows apps is read again.
 */
export function useAppsChanged() {
  const queryClient = useQueryClient();
  return (change?: (apps: AdminApp[]) => AdminApp[]) => {
    if (change) queryClient.setQueryData<AdminApp[]>(ADMIN_APPS_KEY, (apps) => apps && change(apps));
    for (const queryKey of [ADMIN_APPS_KEY, ['apps'], ['today'], ['days']]) void queryClient.invalidateQueries({ queryKey });
  };
}
