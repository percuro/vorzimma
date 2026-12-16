import { describe, expect, it } from 'vitest';
import { AppKeys } from './AppKeys';
import { render, SAM, text } from '../test/render';
import type { AccountKey } from '../lib/types';

const app = (over: Partial<AccountKey>): AccountKey => ({
  source_id: 1,
  kind: 'pomale',
  name: 'pomale',
  public_url: 'https://pomale.example.org',
  open_url: 'https://pomale.example.org',
  key_holder: 'person',
  has_key: false,
  hint: null,
  updated_at: null,
  ...over,
});

const keys = (apps: AccountKey[]) => render(<AppKeys />, [[['apps'], apps]], SAM);

describe('AppKeys', () => {
  it('asks for a missing key with a password field and says where to get it', () => {
    const html = keys([app({})]);
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(text(html)).toContain('Schlüssel fehlt');
    expect(text(html)).toContain('API-Schlüssel');
  });

  it('shows only the end of a saved key, never a field holding it', () => {
    const html = keys([app({ has_key: true, hint: '9f3a', updated_at: '2026-12-15T09:00:00Z' })]);
    expect(text(html)).toContain('verbunden');
    expect(text(html)).toContain('Schlüssel endet auf …9f3a');
    expect(html).not.toContain('type="password"');
  });

  it('leaves the household key to the admins', () => {
    const html = keys([app({ source_id: 2, kind: 'kochma', name: 'kochma', key_holder: 'household', has_key: false })]);
    expect(text(html)).toContain('Haushalts-Schlüssel fehlt');
    expect(text(html)).toContain('Die Verwaltung trägt ihn ein.');
    expect(html).not.toContain('<input');
  });

  it('says that the browser never sees a key again', () => {
    expect(text(keys([]))).toContain('Dein Browser bekommt sie nach dem Speichern nicht mehr zu sehen.');
  });
});
