import { afterEach, describe, expect, it, vi } from 'vitest';
import { goOn, keepRequest, readArrival, settingsLines, wentJustNow } from './signin';

function tab() {
  const kept = new Map<string, string>();
  const replace = vi.fn();
  vi.stubGlobal('window', {
    location: { replace },
    sessionStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  return replace;
}

describe('the page to log in for another app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('takes the request from the address, with everything a sealed text may hold', () => {
    tab();
    expect(readArrival('#request=gAAAA-b_c==')).toEqual({ request: 'gAAAA-b_c==', error: null });
    expect(readArrival('')).toEqual({ request: null, error: null });
  });

  it('still has it after a login that led through another provider', () => {
    tab();
    keepRequest('sealed');
    expect(readArrival('#error=oidc_no_account')).toEqual({ request: 'sealed', error: 'oidc_no_account' });
    // A new one from the app counts more
    expect(readArrival('#request=newer').request).toBe('newer');
  });

  it('forgets it when the server says that it cannot go on', () => {
    tab();
    keepRequest('sealed');
    expect(readArrival('#error=signin_expired')).toEqual({ request: null, error: 'signin_expired' });
  });

  it('goes on through the server, once by itself and then only with a tap', () => {
    const replace = tab();
    keepRequest('a=b&c');
    expect(wentJustNow()).toBe(false);
    goOn('a=b&c', true);
    expect(replace).toHaveBeenCalledWith('/api/v1/oauth/continue?request=a%3Db%26c');
    expect(readArrival('').request).toBeNull();
    expect(wentJustNow()).toBe(true);
    expect(wentJustNow(Date.now() + 60_000)).toBe(false);
    goOn('again', false);
    expect(wentJustNow()).toBe(false);
  });

  it('works without storage', () => {
    vi.stubGlobal('window', { get sessionStorage() { throw new Error('blocked'); } });
    expect(readArrival('#request=sealed').request).toBe('sealed');
    expect(() => keepRequest('sealed')).not.toThrow();
    expect(wentJustNow()).toBe(false);
  });
});

it('writes the lines for the settings file of an app', () => {
  const client = { id: 1, name: 'kochma', client_id: 'k0chma', redirect_uri: '', requires_pkce: true, source_id: 1, created_at: '', last_used_at: null };
  expect(settingsLines({ client, issuer: 'https://home.example.org', client_secret: 's3cret' }, 'vorzimma')).toBe(
    'OIDC_ISSUER=https://home.example.org\nOIDC_CLIENT_ID=k0chma\nOIDC_CLIENT_SECRET=s3cret\nOIDC_LABEL=vorzimma',
  );
});
