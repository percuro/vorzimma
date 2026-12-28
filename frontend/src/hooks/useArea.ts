import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiFetch, errorText } from '../lib/api';
import { keyPlace } from '../lib/keyPlace';
import type { TodaySource } from '../lib/types';
import { useFeedback } from '../components/feedback-context';
import { useT } from '../i18n';
import { useSession } from './useSession';

/** Everything the areas have read: thrown away with the login. */
export const AREA = 'area';

/** What an app says beyond today: its week of meals, its cars, its lists. Always asked afresh, the apps' own pages change it too. */
export function useArea<T>(source: Pick<TodaySource, 'id'>, path: string, enabled = true) {
  return useQuery({
    queryKey: [AREA, source.id, path],
    queryFn: ({ signal }) => apiFetch<T>(`/v1/sources/${source.id}/${path}`, { signal }),
    staleTime: 15_000,
    enabled,
  });
}

const TO_KEY = ['app_key_read_only', 'app_key_refused', 'app_not_connected'];

/** Says why an app did not take something; whoever can put the key right gets there from the message. */
export function useRefused() {
  const t = useT();
  const me = useSession();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  return (error: unknown, source: Pick<TodaySource, 'id'>) => {
    const code = error instanceof ApiError && TO_KEY.includes(error.code ?? '') ? error.code : null;
    if (!code) return toast(errorText(error));
    const household = ((error as ApiError).detail as { params?: { holder?: string } } | null)?.params?.holder === 'household';
    // The household's key is the administration's; everyone else gets on with a connection of their own
    const place = code !== 'app_not_connected' && household && me.role === 'admin' ? 'admin' : 'profile';
    toast(errorText(error), [{ label: place === 'profile' && (household || code === 'app_not_connected') ? t.keys.connect : t.tick.toKey, onClick: () => void navigate(keyPlace(place, source.id)) }]);
  };
}

/** After a change in an app: its area, the day and the days are read again. */
export function useReread() {
  const client = useQueryClient();
  return (source: Pick<TodaySource, 'id'>) =>
    Promise.all([[AREA, source.id], ['today'], ['days']].map((queryKey) => client.invalidateQueries({ queryKey })));
}

/**
 * Writes something into an app and reads its area again. `said`: what to say once it is done. The
 * answer, or null when the app did not take it; the message then says why.
 */
export function useAreaWrite(source: Pick<TodaySource, 'id'>) {
  const { toast } = useFeedback();
  const refused = useRefused();
  const reread = useReread();
  return async <T = object>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body: object | null, said?: string | ((answer: T) => void)): Promise<T | null> => {
    let answer: T | undefined;
    try {
      answer = await apiFetch<T>(`/v1/sources/${source.id}/${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
    } catch (error) {
      refused(error, source);
      // Changed there in the meantime: show what it is now
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) void reread(source);
      return null;
    }
    if (typeof said === 'string') toast(said);
    else said?.(answer);
    await reread(source);
    return answer ?? ({} as T);
  };
}

/** What connecting allowed: without the scope an action leads to "Connect" instead of failing. */
export const allows = (source: Pick<TodaySource, 'scopes'>, scope: string) => source.scopes?.includes(scope) ?? false;
