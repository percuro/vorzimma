import type { ReactNode } from 'react';
import type { TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { ChevronRightIcon } from '../../components/Icons';
import { appHref } from '../../lib/openApp';

type App = Pick<TodaySource, 'name' | 'open_url'>;

/** At the end of a sheet or a page: the app itself, for everything that is done there. */
export function OpenApp({ source, path }: { source: App; path?: string | null }) {
  const t = useT();
  return <a className="button wide" href={appHref(source.open_url, path)}>{t.nav.openApp(source.name)}<ChevronRightIcon /></a>;
}

/** A row that opens its entry in the app; without a page there it is only shown. */
export function LinkRow({ source, path, children }: { source: App; path: string | null; children: ReactNode }) {
  const t = useT();
  if (!path) return <li className="row">{children}</li>;
  return <li><a className="row" href={appHref(source.open_url, path)}>{children}<span className="sr-only">{t.nav.openApp(source.name)}</span><ChevronRightIcon /></a></li>;
}
