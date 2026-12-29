import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Me } from '../lib/types';
import { ME_KEY, useMe } from '../hooks/useMe';
import { SessionContext } from '../hooks/useSession';
import { ANNOUNCER_ID, usePageChange } from '../hooks/usePageChange';
import { useSetupStatus } from '../hooks/useSetupStatus';
import { APP_NAME } from '../app/brand';
import { useT } from '../i18n';
import { Loading } from './Status';
import { OfflineBanner } from './OfflineBanner';
import { CalendarIcon, ChecklistIcon, GridIcon, PlusIcon, SearchIcon, SunIcon, UserIcon } from './Icons';
import { BrandMark } from './BrandMark';
import type { Frame } from '../hooks/useFrame';
import { useOnTop } from '../hooks/useOnTop';
import { useToday } from '../hooks/useToday';
import { AddSheet, loadParts, SearchSheet } from '../pages/today/lazyParts';
import { loadChunk } from '../app/lazy';
import { addable } from '../lib/adding';
import { validDay } from '../lib/dates';

// Who is signed in needs neither of them
const LoginPage = lazy(() => loadChunk(() => import('../pages/LoginPage')).then((m) => ({ default: m.LoginPage })));
const SetupPage = lazy(() => loadChunk(() => import('../pages/SetupPage')).then((m) => ({ default: m.SetupPage })));

export function AppLayout() {
  const me = useMe();
  const t = useT();
  const queryClient = useQueryClient();
  // The last signed-in state: if the session expires, the page stays (with its input) behind the login dialog
  const [lastMe, setLastMe] = useState<Me | null>(null);
  if (me.data && me.data !== lastMe) setLastMe(me.data);

  useEffect(() => {
    const onUnauthorized = () => queryClient.setQueryData(ME_KEY, null);
    // Logged out or account deleted: nothing of this person stays on the device
    const onLogout = () => {
      setLastMe(null);
      for (const key of ['today', 'days', 'apps', 'workouts', 'area']) queryClient.removeQueries({ queryKey: [key] });
    };
    window.addEventListener('app:unauthorized', onUnauthorized);
    window.addEventListener('app:logout', onLogout);
    return () => {
      window.removeEventListener('app:unauthorized', onUnauthorized);
      window.removeEventListener('app:logout', onLogout);
    };
  }, [queryClient]);

  if (me.isPending) return <main className="center"><Loading /></main>;
  if (me.data) return <SignedIn me={me.data} />;
  if (me.isError) {
    return (
      <main className="center">
        <p role="alert">{t.app.serverUnreachable}</p>
        <button type="button" className="button" onClick={() => me.refetch()}>{t.common.retry}</button>
      </main>
    );
  }
  if (lastMe) {
    return (
      <>
        <SignedIn me={lastMe} />
        <LoginOverlay><LoginPage notice={t.app.sessionExpired} /></LoginOverlay>
      </>
    );
  }
  return <SignedOut />;
}

/**
 * On top of everything, an open sheet included (hence a modal dialog, and none that Escape closes):
 * what was typed there is still there after the login.
 */
function LoginOverlay({ children }: { children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="overlay"
      aria-label={t.app.sessionExpired}
      onCancel={(event) => event.preventDefault()}
      // Chrome closes it on the second Escape no matter what
      onClose={(event) => event.currentTarget.showModal()}
    >
      <Suspense fallback={<main className="center"><Loading /></main>}>{children}</Suspense>
    </dialog>
  );
}

/** Login, or the first-run setup while the instance has no account yet. */
function SignedOut() {
  const setup = useSetupStatus();
  if (setup.isPending) return <main className="center"><Loading /></main>;
  return <Suspense fallback={<main className="center"><Loading /></main>}>{setup.data?.needed ? <SetupPage /> : <LoginPage />}</Suspense>;
}

// Made of panes or columns: these pages take the room of a wide window
const BROAD = ['/', '/calendar', '/areas/food', '/areas/money'];
// Two columns of rows
const WIDE = ['/tasks', '/profile', '/admin'];

const roomFor = (pathname: string) => (BROAD.includes(pathname) ? 'content broad' : WIDE.includes(pathname) ? 'content wide' : 'content');

function SignedIn({ me }: { me: Me }) {
  const t = useT();
  const { pathname } = useLocation();
  usePageChange(APP_NAME);
  const search = useOnTop('search');
  const { show } = search;
  useEffect(() => {
    // Offline the sheets come from the service worker's copy; if not, the tap asks again
    loadParts().catch(() => undefined);
  }, []);

  return (
    <SessionContext.Provider value={me}>
      <a className="skip-link" href="#content">{t.nav.skip}</a>
      <header className="topbar">
        <NavLink to="/" className="brand" viewTransition><BrandMark />{APP_NAME}</NavLink>
        <Places />
        <span className="spacer" />
        <button type="button" className="icon-button" aria-label={t.nav.search} onClick={show}><SearchIcon /></button>
        <NavLink to="/profile" className="icon-button" viewTransition aria-label={t.nav.profile}>
          <UserIcon />
        </NavLink>
      </header>
      <UpdateBanner />
      <OfflineBanner />
      {/* Screen readers hear the name of the page after a change of page */}
      <p id={ANNOUNCER_ID} className="sr-only" role="status" />
      <main id="content" className={roomFor(pathname)} tabIndex={-1}>
        <Outlet context={{ search: show } satisfies Frame} />
      </main>
      {search.open && <Suspense><SearchSheet onClose={search.close} /></Suspense>}
    </SessionContext.Provider>
  );
}

/**
 * The places of the overview: today, the calendar, the tasks and habits, and the areas with the apps.
 * At the bottom on a phone (where the thumb is), in the top bar in a wide window.
 */
function Places() {
  const t = useT();
  return (
    <nav className="appnav" aria-label={t.nav.pages}>
      <Place to="/" icon={<SunIcon />}>{t.nav.today}</Place>
      <Place to="/calendar" icon={<CalendarIcon />}>{t.nav.calendar}</Place>
      <QuickAdd />
      <Place to="/tasks" icon={<ChecklistIcon />}>{t.nav.tasks}</Place>
      <Place to="/areas" within icon={<GridIcon />}>{t.nav.areas}</Place>
    </nav>
  );
}

/** "+" on every page: something new for one of the apps. Left out while none of them could take anything. */
function QuickAdd() {
  const t = useT();
  const { today } = useToday();
  // The shortcut at the app's icon (vite.config.ts); not "add", which is a sheet of the administration
  const { open, show, close } = useOnTop('enter');
  // The day the person is looking at, on Today or in the calendar: a new meal or task is meant for that one
  const day = validDay(useSearchParams()[0].get('day'));
  const { can, more } = addable(today.data?.sources ?? []);
  if (can.length === 0 && !more) return null;
  return (
    <>
      <button type="button" className="plus-button" aria-label={t.nav.add} onClick={show}><PlusIcon /></button>
      {open && <Suspense><AddSheet can={can} more={more} day={day && today.data && day > today.data.date ? day : undefined} onClose={close} /></Suspense>}
    </>
  );
}

/** `within`: also marked on the pages below it */
function Place({ to, within = false, icon, children }: { to: string; within?: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <NavLink to={to} end={!within} viewTransition>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{children}</span>
    </NavLink>
  );
}

/** Offers a reload when the service worker has a new version (see main.tsx). */
function UpdateBanner() {
  const t = useT();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const show = () => setAvailable(true);
    window.addEventListener('app:update-available', show);
    return () => window.removeEventListener('app:update-available', show);
  }, []);
  if (!available) return null;
  return (
    <div className="banner" role="status">
      <span>{t.app.updateAvailable}</span>
      <button type="button" className="button small primary" onClick={() => window.dispatchEvent(new Event('app:apply-update'))}>
        {t.app.reload}
      </button>
    </div>
  );
}
