import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, errorText } from '../lib/api';
import type { Me } from '../lib/types';
import { ME_KEY } from '../hooks/useMe';
import { APP_NAME } from '../app/brand';
import { useT } from '../i18n';
import { useMeta } from '../hooks/useMeta';
import { LegalLinks } from '../components/LegalLinks';
import { OidcButton } from '../components/OidcButton';
import { useCallbackParams } from '../hooks/useCallbackParams';
import { callbackErrorText } from '../lib/oidc';

interface LoginPageProps {
  title?: string;
  /** Over a page that is open: only the login, no ways that lead elsewhere */
  notice?: string;
  /** For another app (SigninPage): where it goes on to, and what is known already */
  signin?: { text: string; error: string | null; username: string; onDone: () => void };
}

export function LoginPage({ title = APP_NAME, notice, signin }: LoginPageProps) {
  const t = useT();
  const meta = useMeta();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState(signin?.username ?? '');
  const [password, setPassword] = useState('');
  // Coming back from the provider with an error (/login#error=oidc_no_account)
  const callback = useCallbackParams();
  const callbackError = callbackErrorText(signin?.error ?? callback.error);
  const passwords = meta.data?.password_login !== false;
  const oidc = !!meta.data?.oidc;
  const login = useMutation({
    mutationFn: () =>
      apiFetch<Me>('/v1/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
    onSuccess: (me) => {
      queryClient.setQueryData(ME_KEY, me);
      signin?.onDone();
    },
  });

  // For another app the page stays until the browser is on its way
  const busy = login.isPending || (!!signin && login.isSuccess);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate();
  };

  return (
    <main className="center">
      <form className="card login" onSubmit={submit}>
        <h1>{title}</h1>
        {notice && <p className="notice m-0">{notice}</p>}
        {signin && <p className="m-0">{signin.text}</p>}
        {callbackError && <p className="error" role="alert">{callbackError}</p>}
        {passwords && <>
        <label className="field">
          <span>{t.auth.username}</span>
          <input name="username" autoComplete="username" autoCapitalize="none" required
            value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="field">
          <span>{t.auth.password}</span>
          <input name="password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {login.isError && <p className="error" role="alert">{errorText(login.error)}</p>}
        <button type="submit" className="button primary" disabled={busy}>
          {busy ? t.auth.loggingIn : t.auth.login}
        </button>
        </>}
        {oidc && passwords && <p className="subtle divider">{t.oidc.or}</p>}
        {oidc && <OidcButton action="login" primary={!passwords} body={() => ({ purpose: 'login', ...(signin && { return_to: '/signin', fresh: true }) })} />}
        {meta.data?.mail && passwords && !notice && (
          <Link to="/forgot-password" className="link-button">{t.auth.forgotPassword}</Link>
        )}
        {meta.data?.registration === 'open' && !notice && !signin && (
          <p className="subtle m-0">{t.auth.noAccount} <Link to="/register">{t.auth.register}</Link></p>
        )}
        <LegalLinks />
      </form>
    </main>
  );
}
