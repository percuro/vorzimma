import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionContext } from '../hooks/useSession';
import { I18nContext } from '../i18n/context';
import { de } from '../i18n/de';
import type { Me } from '../lib/types';

export const ALEX: Me = {
  id: 1,
  username: 'alex',
  display_name: 'Alex',
  locale: 'de',
  backdrop: 'mountains',
  hide_amounts: false,
  role: 'admin',
  email: null,
  email_pending: null,
  today: '2026-12-16',
  timezone: 'Europe/Vienna',
  has_password: true,
  oidc: null,
};

export const SAM: Me = { ...ALEX, id: 2, username: 'sam', display_name: 'Sam', role: 'user' };

/**
 * Renders a page once, the way the server would, with the answers its queries would get already
 * in the cache, at `path` where the address matters (an open sheet). Enough to check what a page shows for a given answer, without a browser.
 */
export function render(page: ReactElement, data: [readonly unknown[], unknown][], me: Me = ALEX, path = '/'): string {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  for (const [key, value] of data) client.setQueryData(key, value);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <I18nContext.Provider value={{ lang: 'de', t: de }}>
        <SessionContext.Provider value={me}>
          <MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>
        </SessionContext.Provider>
      </I18nContext.Provider>
    </QueryClientProvider>,
  );
}

/** The text of rendered markup, without tags and with single spaces, to compare sentences. */
export const text = (html: string) =>
  html
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,:])/g, '$1')
    .trim();
