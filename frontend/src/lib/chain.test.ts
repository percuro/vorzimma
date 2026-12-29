import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '../i18n';
import { failures, newChain, nextInChain, placeInChain, readChain, saveChain, withFailure } from './chain';

const KOCHMA = { id: 1, name: 'kochma' };
const MACHMA = { id: 2, name: 'machma' };
const TEILMA = { id: 3, name: 'teilma' };

beforeAll(() => loadMessages('de'));
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) });
});
afterEach(() => vi.unstubAllGlobals());

const page = (id: number) => Promise.resolve(`https://app-${id}.example.org/connect`);

describe('connecting several apps', () => {
  it('goes from one to the next and remembers what is left', async () => {
    expect(await nextInChain(newChain([KOCHMA, MACHMA]), page)).toBe('https://app-1.example.org/connect');
    const kept = readChain()!;
    expect([kept.at, kept.rest, placeInChain(kept)]).toEqual([KOCHMA, [MACHMA], 1]);
    expect(await nextInChain(kept, page)).toBe('https://app-2.example.org/connect');
    expect(await nextInChain(readChain()!, page)).toBeNull();
    expect(failures()).toEqual({});
  });

  it('passes over an app that does not answer, and says so at the end', async () => {
    const ask = vi.fn((id: number) => (id === 2 ? Promise.reject(new Error('gone')) : page(id)));
    expect(await nextInChain(newChain([MACHMA, TEILMA]), ask)).toBe('https://app-3.example.org/connect');
    // Not yet: the browser is still on its way
    expect(failures()).toEqual({});
    expect(await nextInChain(withFailure(readChain()!, 'too late'), ask)).toBeNull();
    const failed = failures();
    expect(Object.keys(failed)).toEqual(['2', '3']);
    expect(failed[3]).toBe('too late');
  });

  it('asks to let others in only where that was wanted', async () => {
    const ask = vi.fn(page);
    await nextInChain(newChain([KOCHMA], { invite: true, back: '/admin?open=invite' }), ask);
    expect(ask).toHaveBeenCalledWith(1, { invite: true });
    expect(readChain()!.back).toBe('/admin?open=invite');
  });

  it('never leads to another site, whatever stands in the storage', () => {
    for (const back of ['https://example.org', '//example.org', 'steps']) {
      saveChain({ ...newChain([KOCHMA]), back });
      expect(readChain()).toBeNull();
    }
    sessionStorage.setItem('connect-chain', 'no json');
    expect(readChain()).toBeNull();
  });
});
