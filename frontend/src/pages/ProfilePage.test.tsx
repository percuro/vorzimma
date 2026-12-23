import { describe, expect, it, vi } from 'vitest';
import { META_KEY } from '../hooks/useMeta';
import { ALEX, render, SAM, text } from '../test/render';
import type { AccountKey, Me } from '../lib/types';
import { ProfilePage } from './ProfilePage';

// A sheet hangs at the end of the body; here it simply stands where it is written
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (children: unknown) => children }));
vi.stubGlobal('document', { body: null });
vi.stubGlobal('window', { location: { hash: '' } });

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
const SAVED = app({ has_key: true, hint: '9f3a', updated_at: '2026-12-15T09:00:00Z' });
const KOCHMA = app({ source_id: 2, kind: 'kochma', name: 'kochma', key_holder: 'household' });

const page = (apps: AccountKey[], open?: string, me: Me = SAM) =>
  render(<ProfilePage />, [[['apps'], apps], [META_KEY, { oidc: null, mail: false }]], me, open ? `/profile?open=${open}` : '/profile');
/** What stands in the open sheet */
const sheet = (html: string) => html.slice(html.indexOf('<dialog'));

describe('ProfilePage', () => {
  it('shows every setting with what it is set to, and no form', () => {
    const html = page([SAVED]);
    expect(text(html)).toContain('Sam');
    expect(text(html)).toContain('Berge');
    expect(html).not.toContain('<form');
    expect(html).not.toContain('<dialog');
  });

  it('says in the row of an app whether its key is there', () => {
    expect(text(page([app({})]))).toContain('Schlüssel fehlt');
    const connected = text(page([SAVED]));
    expect(connected).toContain('Verbunden');
    expect(connected).not.toContain('Schlüssel fehlt');
  });

  it('asks for a missing key with a password field and says where to get it', () => {
    const html = sheet(page([app({})], 'app-1'));
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(text(html)).toContain('API-Schlüssel');
  });

  it('shows only the end of a saved key, never a field holding it', () => {
    const html = sheet(page([SAVED], 'app-1'));
    expect(text(html)).toContain('…9f3a');
    expect(html).not.toContain('type="password"');
  });

  it('leaves the household key to the admins', () => {
    for (const me of [SAM, ALEX]) expect(sheet(page([KOCHMA], 'app-2', me))).not.toContain('<input');
  });

  it('opens nothing for an app that is not there', () => {
    expect(page([SAVED], 'app-9')).not.toContain('<dialog');
  });

  it('offers the six pictures, the own one chosen', () => {
    const html = sheet(page([], 'backdrop'));
    expect(html.match(/type="radio"/g)).toHaveLength(6);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="mountains"|<input[^>]*value="mountains"[^>]*checked=""/);
  });
});
