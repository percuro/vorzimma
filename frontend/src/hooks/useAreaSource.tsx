import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AppKind, TodaySource } from '../lib/types';
import { useAreaT } from '../i18n/areas';
import { queryState } from '../components/queryState';
import { NoApps } from '../components/NoApps';
import { Missing } from '../pages/today/Missing';
import { useSession } from './useSession';
import { useToday } from './useToday';

type AreaSource = { title: string; source: TodaySource; day: string; retry: () => void; state: null } | { title: string; source: null; day?: undefined; state: ReactElement };

/**
 * The app behind an area: with several of one kind the one in the address (`?source=`), else the first; it
 * then lends the page its name. Without one that answers, `state` is what the page shows instead.
 */
export function useAreaSource(kind: AppKind, name: string): AreaSource {
  const w = useAreaT();
  const me = useSession();
  const [params] = useSearchParams();
  const { today, retry } = useToday();
  const waiting = queryState([today], today.data !== undefined);
  if (waiting) return { title: name, source: null, state: waiting };
  const day = today.data!;
  const admin = me.role === 'admin';
  const all = day.sources.filter((source) => source.kind === kind);
  const source = all.find((entry) => entry.id === Number(params.get('source'))) ?? all[0];
  if (!source) return { title: name, source: null, state: day.sources.length === 0 ? <NoApps admin={admin} /> : <p className="empty">{w.noApp}</p> };
  const title = all.length > 1 ? source.name : name;
  // Nothing to say about today is no reason to have nothing to say at all
  if (source.status !== 'ok' && source.reason !== 'no_data') return { title, source: null, state: <Missing source={source} admin={admin} onRetry={retry} /> };
  return { title, source, day: day.date, retry, state: null };
}
