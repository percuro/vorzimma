import { describe, expect, it } from 'vitest';
import { AdminApps } from './AdminApps';
import { render, text } from '../test/render';
import type { AdminApp, AppState, Meta } from '../lib/types';
import { META_KEY } from '../hooks/useMeta';

const KOCHMA: AdminApp = {
  id: 1,
  kind: 'kochma',
  name: 'kochma',
  public_url: 'https://kochma.example.org',
  internal_url: 'http://kochma:8000',
  group_id: 3,
  enabled: true,
  pass_login: true,
  position: 1,
  key_holder: 'household',
  household_key_hint: 'c0de',
  person_keys: 0,
};

const POMALE: AdminApp = {
  ...KOCHMA,
  id: 2,
  kind: 'pomale',
  name: 'pomale',
  public_url: 'https://pomale.example.org',
  internal_url: null,
  group_id: null,
  enabled: false,
  pass_login: false,
  position: 2,
  key_holder: 'person',
  household_key_hint: null,
  person_keys: 2,
};

const CALENDAR: AdminApp = {
  ...KOCHMA, id: 3, kind: 'calendar', name: 'Müllabfuhr', public_url: '', internal_url: null, group_id: null, pass_login: false, position: 3, household_key_hint: 'abfall.example.org',
};

const admin = (apps: AdminApp[], meta?: Partial<Meta>, states?: AppState[]) =>
  render(<AdminApps />, [
    [['admin', 'apps'], apps],
    ...(states ? [[['admin', 'apps', 'state'], states] as [readonly unknown[], unknown]] : []),
    ...(meta ? [[META_KEY, meta] as [readonly unknown[], unknown]] : []),
  ]);

const UP: AppState = { id: 1, reachable: true, version: '1.2.0', reason: null, warning: null, needs_version: null };

describe('AdminApps', () => {
  it('describes each app in one line', () => {
    const html = text(admin([KOCHMA, POMALE]));
    expect(html).toContain('https://kochma.example.org · liest über http://kochma:8000 · Haushalt 3 · Haushalts-Schlüssel endet auf …c0de');
    expect(html).toContain('https://pomale.example.org · 2 Personen haben einen Schlüssel');
    expect(html).toContain('ausgeblendet');
  });

  it('passes the login through only with a provider here', () => {
    expect(text(admin([KOCHMA]))).not.toContain('angemeldet');
    const html = text(admin([KOCHMA, POMALE], { oidc: { label: 'Pocket ID' } }));
    expect(html).toContain('Haushalts-Schlüssel endet auf …c0de');
    expect(html).toContain('https://kochma.example.org · öffnet angemeldet über Pocket ID');
    expect(html).not.toContain('https://pomale.example.org · öffnet angemeldet');
    expect(html).toContain('Meldet sich wie hier über Pocket ID an');
  });

  it('offers the household key only where the household has one', () => {
    const html = admin([KOCHMA, POMALE]);
    expect(html).toContain('id="household-key-1"');
    expect(html).not.toContain('id="household-key-2"');
  });

  it('shows of a calendar only where it comes from, and asks for nothing an app needs', () => {
    const html = admin([CALENDAR], { oidc: { label: 'Pocket ID' } }, [{ ...UP, id: 3, reachable: false, version: null, reason: 'moved' }]);
    const row = text(html.slice(0, html.indexOf('App hinzufügen')));
    expect(row).toContain('liest von abfall.example.org');
    expect(row).toContain('Nicht erreichbar: die Adresse leitet auf eine andere weiter');
    expect(row).toContain('Neue Adresse für Müllabfuhr');
    expect(row).not.toMatch(/Haushalts-Schlüssel|Meldet sich wie hier|Adresse für den Server/);
  });

  it('cannot move the first app up or the last one down', () => {
    const html = admin([KOCHMA, POMALE]);
    expect(html).toMatch(/aria-label="kochma nach oben" disabled=""/);
    expect(html).toMatch(/aria-label="pomale nach unten" disabled=""/);
    expect(html).not.toMatch(/aria-label="kochma nach unten" disabled=""/);
  });

  it('says whether each app answers, and in which version', () => {
    const html = text(admin([KOCHMA, POMALE], undefined, [UP, { ...UP, id: 2, reachable: false, version: null, reason: 'timeout' }]));
    expect(html).toContain('Erreichbar · Version 1.2.0');
    expect(html).toContain('Nicht erreichbar: keine Antwort in drei Sekunden. Geprüft wird die Adresse, über die vorzimma die App liest.');
    expect(text(admin([KOCHMA], undefined, [{ ...UP, version: null }]))).toContain('Erreichbar');
    // Until the apps have answered
    expect(text(admin([KOCHMA]))).toContain('Wird geprüft …');
  });

  it('warns when an app is too old to log in through the provider', () => {
    const old: AppState = { ...UP, version: '1.1.0', warning: 'pass_login_too_old', needs_version: '1.2.0' };
    const html = text(admin([KOCHMA], { oidc: { label: 'Pocket ID' } }, [old]));
    expect(html).toContain('kochma 1.1.0 kann die Anmeldung über Pocket ID noch nicht übernehmen; das geht ab Version 1.2.0.');
    expect(text(admin([KOCHMA], { oidc: { label: 'Pocket ID' } }, [UP]))).not.toContain('noch nicht übernehmen');
  });
});
