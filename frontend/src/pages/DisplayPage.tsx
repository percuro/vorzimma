import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { Loading, LoadError } from '../components/Status';
import { useDisplayT } from '../i18n/display';
import { ApiError, apiFetch, errorText } from '../lib/api';
import { applyAppearance } from '../lib/appearance';
import { isNight, momentIn, type WallRead } from '../lib/wall';
import { Wall } from './display/Wall';
import '../styles/display.css';

const WALL_KEY = ['display'] as const;
const EVERY = 5 * 60_000;
const notOpen = (error: unknown) => error instanceof ApiError && error.status === 401;

/**
 * PUBLIC_URL/display: a screen on the wall, without an account. The link of the administration carries the
 * code in the fragment, which browsers never send to the server; from then on the device has a cookie.
 */
export function DisplayPage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Here, not in the form: a link that is no good leads to the form without one, and that says why
  const open = useMutation({
    mutationFn: (code: string) => apiFetch<void>('/v1/display/open', { method: 'POST', body: JSON.stringify({ code }) }),
    onSuccess: () => void queryClient.resetQueries({ queryKey: WALL_KEY }),
    onSettled: () => void navigate('/display', { replace: true }),
  });
  const wall = useQuery({
    queryKey: WALL_KEY,
    queryFn: () => apiFetch<WallRead>('/v1/display'),
    enabled: hash.length < 2,
    refetchInterval: EVERY,
    refetchIntervalInBackground: true,
    // Whatever the browser believes about its connection: the next answer counts
    networkMode: 'always',
    retry: (failures, error) => !notOpen(error) && failures < 2,
  });
  if (hash.length > 1) return <Open code={hash.slice(1)} open={open} />;
  if (notOpen(wall.error)) return <Open code="" open={open} />;
  if (!wall.data) return <main className="center">{wall.isError ? <LoadError error={wall.error} onRetry={() => void wall.refetch()} /> : <Loading />}</main>;
  return <Shown wall={wall.data} at={wall.dataUpdatedAt} refetch={() => void wall.refetch()} />;
}

/** Lets the device in. A link is not used up by being opened: it takes a tap. */
function Open({ code, open }: { code: string; open: UseMutationResult<void, Error, string> }) {
  const w = useDisplayT();
  const [typed, setTyped] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    open.mutate(code || typed);
  };
  return (
    <main className="center">
      <form className="card login" onSubmit={submit}>
        <h1>{w.openTitle}</h1>
        <p className="m-0">{w.openText}</p>
        {!code && (
          <label className="field">
            <span>{w.code}</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} required maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="code-hint" />
            <span className="hint" id="code-hint">{w.codeHint}</span>
          </label>
        )}
        {open.isError && <p className="error m-0" role="alert">{errorText(open.error)}</p>}
        <button type="submit" className="button primary" disabled={open.isPending}>{w.openHere}</button>
      </form>
    </main>
  );
}

function Shown({ wall, at, refetch }: { wall: WallRead; at: number; refetch: () => void }) {
  const now = useMoment(wall.timezone);
  const night = isNight(now);
  const [loaded] = useState(wall.version);
  useAwake();
  // A new day: ask at once, and every minute until the server has it too
  const behind = wall.date < now.slice(0, 10);
  useEffect(() => { if (behind) refetch(); }, [behind, now]); // eslint-disable-line react-hooks/exhaustive-deps -- once a minute, not whenever the function is a new one
  useEffect(() => {
    if (!night) return;
    applyAppearance('dark');
    return () => applyAppearance();
  }, [night]);
  // Nobody taps "Reload" on a wall
  useEffect(() => {
    const take = () => window.dispatchEvent(new Event('app:apply-update'));
    window.addEventListener('app:update-available', take);
    return () => window.removeEventListener('app:update-available', take);
  }, []);
  useEffect(() => { void keepUp(wall.version !== loaded); }, [wall.version, loaded, at]);
  return <Wall wall={wall} now={now} asOf={momentIn(wall.timezone, new Date(at))} />;
}

/** The minute on the household's clock */
function useMoment(timezone: string): string {
  const [now, setNow] = useState(() => momentIn(timezone, new Date()));
  useEffect(() => {
    const look = () => setNow(momentIn(timezone, new Date()));
    look();
    const timer = window.setInterval(look, 5_000);
    return () => window.clearInterval(timer);
  }, [timezone]);
  return now;
}

/** The server has a new version: the service worker fetches it, and the page loads itself again. */
async function keepUp(outdated: boolean) {
  try {
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker?.waiting) window.dispatchEvent(new Event('app:apply-update'));
    else if (outdated && worker) await worker.update();
    else if (outdated) window.location.reload();
  } catch {
    // Not reachable just now: with the next answer again
  }
}

/** Keeps the screen on where the browser allows it; it lets go whenever the page is hidden. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let left = false;
    const hold = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (left) await next.release();
        else lock = next;
      } catch {
        // Unknown here, or refused to save the battery: the settings of the device decide
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, []);
}
