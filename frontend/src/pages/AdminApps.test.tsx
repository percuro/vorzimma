import { describe, expect, it } from 'vitest';
import { AdminApps } from './AdminApps';
import { render, text } from '../test/render';
import type { AdminApp, Meta } from '../lib/types';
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

const admin = (apps: AdminApp[], meta?: Partial<Meta>) =>
  render(<AdminApps />, [[['admin', 'apps'], apps], ...(meta ? [[META_KEY, meta] as [readonly unknown[], unknown]] : [])]);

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

  it('cannot move the first app up or the last one down', () => {
    const html = admin([KOCHMA, POMALE]);
    expect(html).toMatch(/aria-label="kochma nach oben" disabled=""/);
    expect(html).toMatch(/aria-label="pomale nach unten" disabled=""/);
    expect(html).not.toMatch(/aria-label="kochma nach unten" disabled=""/);
  });
});
