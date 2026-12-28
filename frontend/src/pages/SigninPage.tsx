import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { LegalLinks } from '../components/LegalLinks';
import { Loading, LoadError } from '../components/Status';
import { useProviderT } from '../i18n/provider';
import { ApiError, apiFetch, errorText } from '../lib/api';
import { callbackErrorText, clearHashParams } from '../lib/oidc';
import { goOn, keepRequest, readArrival, wentJustNow, type SigninRead } from '../lib/signin';
import { LoginPage } from './LoginPage';

/**
 * PUBLIC_URL/signin: an app has sent somebody here to log in (vorzimma as a login provider). Whoever is
 * logged in goes on without noticing; everybody else logs in first.
 */
export function SigninPage() {
  const [{ request, error }] = useState(() => readArrival(window.location.hash));
  useEffect(() => {
    keepRequest(request);
    clearHashParams();
  }, [request]);
  if (!request) return <Failed text={callbackErrorText(error ?? 'signin_request_invalid')} />;
  return <Signin request={request} error={error} />;
}

function Signin({ request, error }: { request: string; error: string | null }) {
  const w = useProviderT();
  const [again] = useState(() => wentJustNow());
  const asked = useQuery({
    queryKey: ['signin', request],
    queryFn: () => apiFetch<SigninRead>('/v1/oauth/request', { method: 'POST', body: JSON.stringify({ request }) }),
    staleTime: Infinity,
    gcTime: 0,
    retry: (failures, failed) => !(failed instanceof ApiError) && failures < 2,
  });
  const ready = !!asked.data?.ready;
  useEffect(() => {
    if (ready && !again) goOn(request, true);
  }, [ready, again, request]);

  if (asked.isError) {
    if (asked.error instanceof ApiError && asked.error.status < 500) return <Failed text={errorText(asked.error)} />;
    return <main className="center"><LoadError error={asked.error} onRetry={() => void asked.refetch()} /></main>;
  }
  if (!asked.data) return <main className="center"><Loading /></main>;
  const { app, login_hint: hint } = asked.data;
  if (!ready) {
    return <LoginPage title={w.signIn} signin={{ text: w.goesOn(app), error, username: hint ?? '', onDone: () => goOn(request, false) }} />;
  }
  if (!again) return <main className="center"><p role="status">{w.going(app)}</p></main>;
  return (
    <main className="center">
      <div className="card login">
        <h1>{w.signIn}</h1>
        <p className="m-0">{w.stuck(app)}</p>
        <button type="button" className="button primary" onClick={() => goOn(request, false)}>{w.goOn(app)}</button>
      </div>
    </main>
  );
}

function Failed({ text }: { text: string }) {
  const w = useProviderT();
  return (
    <main className="center">
      <div className="card login">
        <h1>{w.failed}</h1>
        <p className="error m-0" role="alert">{text}</p>
        <p className="m-0">{w.startAgain}</p>
        <Link to="/" className="button">{w.home}</Link>
        <LegalLinks />
      </div>
    </main>
  );
}
