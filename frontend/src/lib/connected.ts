/**
 * Back from an app that was to be connected: `/connected#state=…&code=…`, or `#state=…&error=…` when
 * the person did not confirm it there. The fragment is read once, before the router starts, and taken
 * off the address: the code must not stay in the history, and a login on the way may not lose it.
 */
import { apiFetch } from './api';
import type { AccountKey } from './types';

const PATH = '/connected';

export interface ConnectAnswer {
  state: string;
  /** null: not confirmed in the app */
  code: string | null;
}

export function readAnswer(hash: string): ConnectAnswer | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const state = params.get('state') ?? '';
  const code = params.get('code');
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) return null;
  if (code === null) return params.has('error') ? { state, code: null } : null;
  return /^[A-Za-z0-9._~-]{16,200}$/.test(code) ? { state, code } : null;
}

let answer: ConnectAnswer | null = null;

/** Once, before the router is created */
export function takeAnswer(): void {
  if (typeof window === 'undefined' || window.location.pathname !== PATH) return;
  answer = readAnswer(window.location.hash);
  if (window.location.hash) window.history.replaceState(window.history.state, '', PATH);
}

/** Hands the code to the server, which exchanges it for the key; null: nothing was connected. A code works once. */
export async function finishConnection(): Promise<AccountKey | null> {
  if (!answer) return null;
  const connected = await apiFetch<AccountKey | null>('/v1/account/keys/connected', { method: 'POST', body: JSON.stringify(answer) });
  answer = null;
  return connected;
}
