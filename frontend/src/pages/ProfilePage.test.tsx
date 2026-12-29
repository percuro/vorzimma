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
  connectable: false,
  connected: false,
  outdated: false,
  invited_by: null,
  may_invite: false,
  group_name: null,
  account_name: null,
  ...over,
});
const SAVED = app({ has_key: true, hint: '9f3a', updated_at: '2026-12-15T09:00:00Z' });
const CONNECTED = app({ has_key: true, updated_at: '2026-12-28T09:00:00Z', connectable: true, connected: true, account_name: 'Sam' });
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
    expect(text(page([app({})]))).toContain('Nicht verbunden');
    const entered = text(page([SAVED]));
    expect(entered).toContain('Mit eingetragenem Schlüssel');
    expect(entered).not.toContain('Nicht verbunden');
  });

  it('offers to connect several apps in one go, and with an invitation only those that came with it', () => {
    const open = [1, 2, 3].map((id) => app({ source_id: id, name: `app ${id}`, connectable: true }));
    expect(text(page(open))).toContain('3 Apps verbinden');
    expect(text(page([open[0], { ...open[1], invited_by: 'Alex' }, { ...open[2], invited_by: 'Alex' }]))).toContain('2 Apps verbinden');
    // One alone has its own row
    expect(text(page([open[0], CONNECTED]))).not.toContain('verbinden');
  });

  it('says who invited somebody to an app, and leaves a way for an account that is there already', () => {
    const html = text(sheet(page([app({ connectable: true, invited_by: 'Alex' })], 'app-1')));
    expect(html).toContain('Alex hat dich zu pomale eingeladen. Einen Zugang legst du dort in einem Schritt an.');
    expect(html).toContain('Mit pomale verbinden');
    expect(html).toContain('Ich habe dort schon einen Zugang');
  });

  it('tells a connected app from one with an entered key, and names the household chosen there', () => {
    expect(text(page([CONNECTED]))).toContain('pomale Verbunden');
    expect(text(page([{ ...CONNECTED, kind: 'kochma', name: 'kochma', group_name: 'Zuhause' }]))).toContain('Verbunden mit „Zuhause“');
    expect(text(page([CONNECTED]))).not.toContain('Neu verbinden');
    expect(text(page([{ ...CONNECTED, outdated: true }]))).toContain('Neu verbinden');
  });

  it('offers to connect first, and the key by hand below', () => {
    const html = sheet(page([app({ connectable: true })], 'app-1'));
    expect(text(html)).toContain('Mit pomale verbinden');
    expect(text(html)).toContain('Du bestätigst einmal in pomale');
    expect(text(html)).toContain('Schlüssel von Hand eintragen');
    expect(html).not.toContain('<input');
  });

  it('lets everybody connect an app of the household, without a key by hand', () => {
    const html = sheet(page([{ ...KOCHMA, connectable: true, has_key: true }], 'app-2'));
    expect(text(html)).toContain('Mit kochma verbinden');
    expect(text(html)).toContain('Schlüssel des Haushalts');
    expect(text(html)).not.toContain('von Hand');
  });

  it('says as whom an app is connected, and lets go of it again', () => {
    const html = text(sheet(page([{ ...CONNECTED, kind: 'kochma', name: 'kochma', group_name: 'Zuhause' }], 'app-1')));
    expect(html).toContain('Verbunden als Sam seit');
    expect(html).toContain('Haushalt oder Gruppe: Zuhause');
    expect(html).toContain('Trennen');
  });

  it('asks for a missing key with a password field and says where to get it', () => {
    const html = sheet(page([app({})], 'app-1'));
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(text(html)).toContain('Schlüssel für andere Apps');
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

  it('has the switch for amounts only where an app shows some', () => {
    const LEISTMA = app({ source_id: 3, kind: 'leistma', name: 'leistma', has_key: true });
    expect(text(page([SAVED]))).not.toContain('Beträge');
    expect(text(page([app({ kind: 'fahrma', name: 'fahrma' })]))).toContain('Beträge');
    expect(text(page([LEISTMA]))).toContain('Beträge Auf „Heute“ sichtbar');
    const TEILMA = app({ source_id: 4, kind: 'teilma', name: 'teilma' });
    expect(text(page([TEILMA]))).toContain('Beträge Auf „Heute“ sichtbar');
    expect(text(sheet(page([TEILMA], 'app-4')))).toContain('„Eigenen Stand lesen“');
    expect(text(page([LEISTMA], undefined, { ...SAM, hide_amounts: true }))).toContain('Beträge Auf „Heute“ verborgen');
    expect(sheet(page([LEISTMA], 'amounts', { ...SAM, hide_amounts: true }))).toMatch(/type="checkbox"[^>]*checked/);
    expect(text(sheet(page([app({ kind: 'leistma', name: 'leistma' })], 'app-1')))).toContain('was für dich frei und fällig ist');
  });

  it('offers the six pictures, the own one chosen', () => {
    const html = sheet(page([], 'backdrop'));
    expect(html.match(/type="radio"/g)).toHaveLength(6);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="mountains"|<input[^>]*value="mountains"[^>]*checked=""/);
  });
});
