/**
 * Several apps connected one after the other: each asks for its confirmation on its own page, and coming
 * back from one the browser goes on to the next. What is left stands in this tab's storage, because every
 * step leaves the page. One that is declined or fails is passed over; it does not stop the others.
 */
import { apiFetch, errorText } from './api';

const KEY = 'connect-chain';

export interface ChainApp {
  id: number;
  name: string;
}

export interface Chain {
  /** Still to come */
  rest: ChainApp[];
  /** The one the browser is at */
  at: ChainApp | null;
  total: number;
  /** Ask as well to let new people into the app from here (admins only) */
  invite: boolean;
  /** Where it ends */
  back: string;
  /** Why one was passed over, by its number */
  failed: Record<number, string>;
}

export const newChain = (apps: ChainApp[], { invite = false, back = '/steps' } = {}): Chain => ({ rest: apps, at: null, total: apps.length, invite, back, failed: {} });

export function readChain(): Chain | null {
  try {
    const chain = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Chain | null;
    // The way back is a page of this app, nothing else
    return chain && Array.isArray(chain.rest) && /^\/(?!\/)/.test(chain.back) ? chain : null;
  } catch {
    return null;
  }
}

export function saveChain(chain: Chain | null): void {
  try {
    if (chain) sessionStorage.setItem(KEY, JSON.stringify(chain));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Not allowed: then it ends after the first app
  }
}

/** What went wrong on the way, once the chain has ended: for the page it ends at. */
export function failures(): Record<number, string> {
  const chain = readChain();
  return chain && !chain.at && chain.rest.length === 0 ? chain.failed : {};
}

/** The address of an app's page to confirm it. */
export const askToConnect = async (id: number, options: { invite?: boolean; own_access?: boolean } = {}) =>
  (await apiFetch<{ url: string }>(`/v1/account/keys/${id}/connect`, { method: 'POST', body: JSON.stringify(options) })).url;

/** The one the browser was at did not work out, and why. */
export const withFailure = (chain: Chain, why: string): Chain => (chain.at ? { ...chain, failed: { ...chain.failed, [chain.at.id]: why } } : chain);

/** The address of the next app that can be asked; null when none is left. An app that does not answer is passed over. */
export async function nextInChain(from: Chain, ask = askToConnect): Promise<string | null> {
  let chain = from;
  while (chain.rest.length > 0) {
    chain = { ...chain, at: chain.rest[0], rest: chain.rest.slice(1) };
    saveChain(chain);
    try {
      return await ask(chain.at!.id, { invite: chain.invite });
    } catch (error) {
      chain = withFailure(chain, errorText(error));
    }
  }
  saveChain({ ...chain, at: null });
  return null;
}

/** Which of them the browser is at, from 1. */
export const placeInChain = (chain: Chain) => chain.total - chain.rest.length;
