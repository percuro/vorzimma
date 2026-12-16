import { describe, expect, it } from 'vitest';
import { AdminApps } from './AdminApps';
import { render, text } from '../test/render';
import type { AdminApp } from '../lib/types';

const KOCHMA: AdminApp = {
  id: 1,
  kind: 'kochma',
  name: 'kochma',
  public_url: 'https://kochma.example.org',
  internal_url: 'http://kochma:8000',
  group_id: 3,
  enabled: true,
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
  position: 2,
  key_holder: 'person',
  household_key_hint: null,
  person_keys: 2,
};

const admin = (apps: AdminApp[]) => render(<AdminApps />, [[['admin', 'apps'], apps]]);

describe('AdminApps', () => {
  it('describes each app in one line', () => {
    const html = text(admin([KOCHMA, POMALE]));
    expect(html).toContain('https://kochma.example.org · liest über http://kochma:8000 · Haushalt 3 · Haushalts-Schlüssel endet auf …c0de');
    expect(html).toContain('https://pomale.example.org · 2 Personen haben einen Schlüssel');
    expect(html).toContain('ausgeblendet');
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
