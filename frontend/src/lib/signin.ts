/**
 * vorzimma as a login provider (backend: services/provider_service.py): the page /signin and what the
 * administration gets. The app's request comes sealed in the fragment. It stays in this tab until it goes
 * on: a login through another provider leaves the page and comes back without it.
 */
import { parseHashParams } from './oidc';

export interface ClientRead {
  id: number;
  name: string;
  client_id: string;
  redirect_uri: string;
  requires_pkce: boolean;
  /** The app in the overview it belongs to */
  source_id: number | null;
  created_at: string;
  last_used_at: string | null;
}

/** The secret is in the answer once, never again */
export interface ClientSecret {
  client: ClientRead;
  issuer: string;
  client_secret: string;
}

export interface SigninRead {
  app: string;
  /** Logged in already, and recently enough */
  ready: boolean;
  login_hint: string | null;
}

/** What an app of the suite needs in its settings file */
export const settingsLines = ({ client, issuer, client_secret }: ClientSecret, label: string): string =>
  [`OIDC_ISSUER=${issuer}`, `OIDC_CLIENT_ID=${client.client_id}`, `OIDC_CLIENT_SECRET=${client_secret}`, `OIDC_LABEL=${label}`].join('\n');

const REQUEST = 'signin-request';
const WENT = 'signin-went';
/** Sent back here within this time without anybody doing anything: something goes round in circles */
const AGAIN_MS = 10_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Without storage (blocked by the browser) the page works as long as nobody leaves it */
function kept<T>(ask: (store: Store) => T): T | null {
  try {
    return ask(window.sessionStorage);
  } catch {
    return null;
  }
}

export interface Arrival {
  request: string | null;
  /** From the server (signin_…) or from the login through another provider (oidc_…) */
  error: string | null;
}

/** Changes nothing: React may ask more than once before the page is shown. */
export function readArrival(hash: string): Arrival {
  const { request, error } = parseHashParams(hash);
  // "This cannot go on" is about the request that was here
  if (error?.startsWith('signin_')) return { request: null, error };
  const waiting = kept((store) => store.getItem(REQUEST));
  return { request: request || waiting, error: error || null };
}

export const keepRequest = (request: string | null) =>
  void kept((store) => (request ? store.setItem(REQUEST, request) : store.removeItem(REQUEST)));

/** Whether the page went on by itself a moment ago */
export function wentJustNow(now = Date.now()): boolean {
  const went = Number(kept((store) => store.getItem(WENT)));
  return went > 0 && now - went < AGAIN_MS;
}

/** Back to the server, which sends the browser on to the app. */
export function goOn(request: string, byItself: boolean): void {
  keepRequest(null);
  kept((store) => (byItself ? store.setItem(WENT, String(Date.now())) : store.removeItem(WENT)));
  window.location.replace(`/api/v1/oauth/continue?${new URLSearchParams({ request })}`);
}
