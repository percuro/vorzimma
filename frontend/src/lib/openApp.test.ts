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
    expect(appHref('https://car.example.org')).toBe('https://car.example.org');
  });

  it('opens the page of an entry in place of the page of the pane, logged in the same way', () => {
    displayMode(false);
    expect(appHref('https://car.example.org/g/3', '/g/3/reservation/31')).toBe('https://car.example.org/g/3/reservation/31?from=home');
    expect(appHref('https://car.example.org/g/3?via=provider', '/g/3/trip/512')).toBe(
      'https://car.example.org/g/3/trip/512?via=provider&from=home',
    );
    // An entry without a page of its own
    expect(appHref('https://car.example.org/g/3', null)).toBe('https://car.example.org/g/3?from=home');
    displayMode(true);
    expect(appHref('https://car.example.org/g/3?via=provider', '/g/3/trip/512')).toBe('https://car.example.org/g/3/trip/512?via=provider');
  });

  it('opens an entry that is a sheet of a page', () => {
    displayMode(false);
    expect(appHref('https://money.example.org/?via=provider', '/fixed?open=contract-3')).toBe('https://money.example.org/fixed?via=provider&open=contract-3&from=home');
    displayMode(true);
    expect(appHref('https://money.example.org', '/fixed?open=contract-3')).toBe('https://money.example.org/fixed?open=contract-3');
  });

  it('never leaves the address of the app, whatever stands in the place of the path', () => {
    displayMode(false);
    for (const path of ['//evil.example/x', 'https://evil.example/x', '/\\evil.example', '//evil.example/x?open=1']) {
      expect(new URL(appHref('https://car.example.org/g/3', path)).origin).toBe('https://car.example.org');
    }
  });
});
