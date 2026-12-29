import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { ClientRead } from '../lib/signin';
import type { AdminApp, AdminUser, AppState, InvitableApp, InvitationRead, PersonApp } from '../lib/types';
import type { DisplayRead } from '../lib/wall';

/** Everything the administration shows; a change to one account may touch all of it. */
export const ADMIN_KEY = ['admin'] as const;
export const USERS_KEY = ['admin', 'users'] as const;
export const INVITATIONS_KEY = ['admin', 'invitations'] as const;
export const ADMIN_APPS_KEY = ['admin', 'apps'] as const;
export const DISPLAYS_KEY = ['admin', 'displays'] as const;
export const CLIENTS_KEY = ['admin', 'clients'] as const;

export function useUsers() {
  return useQuery({ queryKey: USERS_KEY, queryFn: () => apiFetch<AdminUser[]>('/v1/admin/users') });
}

export function useInvitations() {
  return useQuery({ queryKey: INVITATIONS_KEY, queryFn: () => apiFetch<InvitationRead[]>('/v1/admin/invitations') });
}

/** The apps an invitation can bring along. */
export function useInvitableApps() {
  return useQuery({ queryKey: [...INVITATIONS_KEY, 'apps'], queryFn: () => apiFetch<InvitableApp[]>('/v1/admin/invitations/apps') });
}

export const personAppsKey = (userId: number) => [...USERS_KEY, userId, 'apps'] as const;

/** The apps a person has connected or was invited to; never what they do there. */
export function usePersonApps(userId: number) {
  return useQuery({ queryKey: personAppsKey(userId), queryFn: () => apiFetch<PersonApp[]>(`/v1/admin/users/${userId}/apps`) });
}

export function useDisplays() {
  return useQuery({ queryKey: DISPLAYS_KEY, queryFn: () => apiFetch<DisplayRead[]>('/v1/admin/displays') });
}

/** The apps that log people in here; only where this instance is a login provider. */
export function useClients(enabled: boolean) {
  return useQuery({ queryKey: CLIENTS_KEY, queryFn: () => apiFetch<ClientRead[]>('/v1/admin/clients'), enabled });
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
