import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHref } from './openApp';

function displayMode(standalone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: standalone && query === '(display-mode: standalone)' }));
}

describe('appHref', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('marks the way from the overview in a browser tab', () => {
    displayMode(false);
    expect(appHref('https://car.example.org/g/3')).toBe('https://car.example.org/g/3?from=home');
    expect(appHref('https://habits.example.org/today?via=provider')).toBe(
      'https://habits.example.org/today?via=provider&from=home',
    );
  });

  it('leaves the address as it is in the installed app', () => {
    displayMode(true);
    expect(appHref('https://car.example.org/g/3')).toBe('https://car.example.org/g/3');
  });
});
