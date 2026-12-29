import { describe, expect, it, vi } from 'vitest';
import { META_KEY } from '../hooks/useMeta';
import { render, text } from '../test/render';
import type { AdminApp, AdminUser, AppState, InvitableApp, Meta, PersonApp } from '../lib/types';
import type { ClientRead } from '../lib/signin';
import type { DisplayRead } from '../lib/wall';
import { AdminPage } from './AdminPage';

// A sheet hangs at the end of the body; here it simply stands where it is written
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (children: unknown) => children }));
vi.stubGlobal('document', { body: null });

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
const UP: AppState = { id: 1, reachable: true, version: '1.2.0', reason: null, warning: null, needs_version: null };
const OIDC: Partial<Meta> = { oidc: { label: 'Pocket ID' } };

interface Given {
  open?: string;
  meta?: Partial<Meta>;
  states?: AppState[];
  displays?: DisplayRead[];
  clients?: ClientRead[];
  invitable?: InvitableApp[];
  users?: AdminUser[];
  has?: PersonApp[];
}

const admin = (apps: AdminApp[], { open, meta = {}, states, displays = [], clients, invitable = [], users = [], has = [] }: Given = {}) =>
  render(
    <AdminPage />,
    [
      [['admin', 'users'], users],
      [['admin', 'users', 2, 'apps'], has],
      [['admin', 'invitations'], []],
      [['admin', 'invitations', 'apps'], invitable],
      [['admin', 'displays'], displays],
      [['admin', 'apps'], apps],
      [META_KEY, { ...meta, login_provider: !!clients }],
      ...(clients ? [[['admin', 'clients'], clients] as [readonly unknown[], unknown]] : []),
      ...(states ? [[['admin', 'apps', 'state'], states] as [readonly unknown[], unknown]] : []),
    ],
    undefined,
    open ? `/admin?open=${open}` : '/admin',
  );
/** What stands in the open sheet */
const sheet = (apps: AdminApp[], open: string, given: Given = {}) => {
  const html = admin(apps, { ...given, open });
  return html.includes('<dialog') ? html.slice(html.indexOf('<dialog')) : '';
};

describe('AdminPage', () => {
  it('says in the row of each app whether it answers, and in which version', () => {
    const html = text(admin([KOCHMA, POMALE], { states: [UP, { ...UP, id: 2, reachable: false, version: null, reason: 'timeout' }] }));
    expect(html).toContain('Erreichbar · Version 1.2.0');
    expect(html).toContain('Nicht erreichbar');
    expect(html).toContain('Ausgeblendet');
    // Until the apps have answered
    expect(text(admin([KOCHMA]))).toContain('Wird geprüft …');
  });

  it('names in the row what is left to do', () => {
    expect(text(admin([{ ...KOCHMA, household_key_hint: null, person_keys: 0 }]))).toContain('Noch nicht verbunden');
    // One's own connection does without the household's key and without a number typed in
    expect(text(admin([{ ...KOCHMA, household_key_hint: null, group_id: null, person_keys: 1 }]))).not.toMatch(/fehlt|nicht verbunden/);
    expect(text(admin([{ ...KOCHMA, group_id: null }]))).toContain('Nummer fehlt');
    expect(text(admin([KOCHMA, POMALE, CALENDAR]))).not.toMatch(/fehlt/);
  });

  it('keeps what is entered for an app in its sheet', () => {
    const kochma = text(sheet([KOCHMA, POMALE], 'app-1'));
    for (const part of ['https://kochma.example.org', 'http://kochma:8000', '…c0de']) expect(kochma).toContain(part);
    expect(text(sheet([KOCHMA, POMALE], 'app-2'))).toMatch(/Verbunden 2 Personen Selbst verbinden/);
    expect(text(admin([KOCHMA, POMALE]))).not.toContain('http://kochma:8000');
  });

  it('says why an app does not answer', () => {
    const down = { ...UP, reachable: false, version: null, reason: 'timeout' as const };
    expect(text(sheet([KOCHMA], 'app-1', { states: [down] }))).toContain(
      'Nicht erreichbar: keine Antwort in drei Sekunden. Geprüft wird die Adresse, über die vorzimma die App liest.',
    );
  });

  it('passes the login through only with a provider here', () => {
    expect(text(sheet([KOCHMA], 'app-1'))).not.toContain('Pocket ID');
    expect(sheet([KOCHMA], 'app-1-edit')).not.toContain('type="checkbox"');
    expect(text(sheet([KOCHMA], 'app-1', { meta: OIDC }))).toContain('Pocket ID');
    expect(text(sheet([POMALE], 'app-2', { meta: OIDC }))).not.toContain('Pocket ID');
    expect(sheet([KOCHMA], 'app-1-edit', { meta: OIDC })).toContain('type="checkbox"');
  });

  it('offers the household key only where the household has one, and never shows it', () => {
    const key = sheet([KOCHMA, POMALE], 'app-1-key');
    expect(key).toContain('type="password"');
    expect(key).not.toContain('c0de');
    expect(sheet([KOCHMA, POMALE], 'app-2-key')).not.toContain('type="password"');
  });

  it('shows of a calendar only where it comes from, and asks for nothing an app needs', () => {
    const states = [{ ...UP, id: 3, reachable: false, version: null, reason: 'moved' as const }];
    const details = text(sheet([CALENDAR], 'app-3', { meta: OIDC, states }));
    expect(details).toContain('abfall.example.org');
    expect(details).toContain('Nicht erreichbar: die Adresse leitet auf eine andere weiter');
    expect(details).not.toMatch(/Haushalts-Schlüssel|Pocket ID/);
    expect(sheet([CALENDAR], 'app-3-edit', { meta: OIDC }).match(/<input/g)).toHaveLength(1);
    expect(text(sheet([CALENDAR], 'app-3-key'))).toContain('Neue Adresse für Müllabfuhr');
  });

  it('asks for a new app only what its kind needs', () => {
    expect(sheet([], 'add')).not.toContain('<form');
    expect(sheet([], 'add-kochma')).toContain('type="number"');
    expect(sheet([], 'add-pomale')).not.toContain('type="number"');
    expect(sheet([], 'add-calendar').match(/<input/g)).toHaveLength(2);
  });

  it('cannot move the first app up or the last one down', () => {
    const html = sheet([KOCHMA, POMALE], 'order');
    expect(html).toMatch(/aria-label="kochma nach oben" aria-disabled="true"/);
    expect(html).toMatch(/aria-label="pomale nach unten" aria-disabled="true"/);
    expect(html).toMatch(/aria-label="kochma nach unten" aria-disabled="false"/);
  });

  it('warns when an app is too old to log in through the provider', () => {
    const old: AppState = { ...UP, version: '1.1.0', warning: 'pass_login_too_old', needs_version: '1.2.0' };
    expect(text(sheet([KOCHMA], 'app-1', { meta: OIDC, states: [old] }))).toContain(
      'kochma 1.1.0 kann die Anmeldung über Pocket ID noch nicht übernehmen; das geht ab Version 1.2.0.',
    );
    expect(text(sheet([KOCHMA], 'app-1', { meta: OIDC, states: [UP] }))).not.toContain('noch nicht übernehmen');
  });

  it('opens nothing for an app that is not there', () => {
    expect(sheet([KOCHMA], 'app-9')).toBe('');
  });

  describe('the displays on the wall', () => {
    const KITCHEN: DisplayRead = {
      id: 5, name: 'Küche', created_by: 'alex', active: true, created_at: '2026-12-28T10:00:00', opened: true, device: 'Safari, iPad', last_seen_at: '2026-12-28T11:00:00', code_expires_at: null,
    };

    it('says what they are for as long as there is none', () => {
      expect(text(admin([]))).toContain('Ein Tablet in der Küche kann ohne Anmeldung zeigen, was ansteht.');
    });

    it('names the device and warns when the account behind it is gone', () => {
      expect(text(admin([], { displays: [KITCHEN] }))).toContain('Zuletzt gesehen am');
      expect(text(admin([], { displays: [{ ...KITCHEN, opened: false, device: null, last_seen_at: null }] }))).toContain('Wartet auf ein Gerät');
      const page = text(admin([], { open: 'display-5', displays: [{ ...KITCHEN, active: false }] }));
      expect(page).toContain('Safari, iPad');
      expect(page).toContain('bleibt leer');
      expect(page).toContain('Der Zugang von alex ist deaktiviert');
    });
  });

  describe('the login for other apps', () => {
    const CLIENT: ClientRead = {
      id: 4, name: 'kochma', client_id: 'k0chma', redirect_uri: 'https://kochma.example.org/api/v1/auth/oidc/callback', requires_pkce: true, source_id: 1, created_at: '2026-12-28T10:00:00', last_used_at: null,
    };

    it('is not there as long as this instance is no login provider', () => {
      expect(text(admin([KOCHMA]))).not.toContain('Anmeldung für Apps');
      expect(sheet([KOCHMA], 'signin')).toBe('');
      expect(sheet([KOCHMA], 'client-4')).toBe('');
    });

    it('names the apps and whether anybody has used it', () => {
      expect(text(admin([KOCHMA], { clients: [] }))).toContain('einmal anmelden, überall drin');
      expect(text(admin([KOCHMA], { clients: [CLIENT] }))).toContain('Noch keine Anmeldung');
      expect(text(admin([KOCHMA], { clients: [{ ...CLIENT, last_used_at: '2026-12-28T11:00:00' }] }))).toContain('Letzte Anmeldung am');
    });

    it('offers the apps that are not in yet, no calendar, and any other app', () => {
      const choice = text(sheet([KOCHMA, POMALE, CALENDAR], 'signin', { clients: [CLIENT] }));
      expect(choice).toContain('pomale');
      expect(choice).toContain('Andere App');
      expect(choice).not.toMatch(/kochma|Müllabfuhr/);
      expect(sheet([KOCHMA], 'signin-other', { clients: [] }).match(/<input/g)).toHaveLength(2);
    });

    it('shows of an app its address and its identifier, and that the secret can only be a new one', () => {
      const html = sheet([KOCHMA], 'client-4', { clients: [CLIENT] });
      expect(html).toContain('value="https://kochma.example.org/api/v1/auth/oidc/callback"');
      expect(text(html)).toContain('k0chma');
      expect(text(html)).toContain('gilt das bisherige sofort nicht mehr');
      expect(sheet([KOCHMA], 'client-9', { clients: [CLIENT] })).toBe('');
    });
  });
});

describe('inviting somebody to the apps as well', () => {
  const READY: InvitableApp = { source_id: 1, kind: 'kochma', name: 'kochma', allowed: true, group_name: 'Zuhause' };
  const CLOSED: InvitableApp = { source_id: 2, kind: 'pomale', name: 'pomale', allowed: false, group_name: null };
  const SAM: AdminUser = {
    id: 2, username: 'sam', display_name: 'Sam', role: 'user', is_active: true, email: null, last_seen_at: null, created_at: '2026-12-01T09:00:00Z',
  } as AdminUser;

  it('brings along every app that is ready, and offers to allow the others', () => {
    const html = sheet([KOCHMA, POMALE], 'invite', { invitable: [READY, CLOSED] });
    expect(text(html)).toContain('Was soll die Person bekommen? kochma kommt in „Zuhause“');
    expect(html.match(/<input type="checkbox"[^>]*checked=""/g)).toHaveLength(1);
    expect(text(html)).toContain('Auch pomale erlauben');
  });

  it('explains what allowing is about as long as no app is ready, and says nothing without apps', () => {
    expect(text(sheet([KOCHMA], 'invite', { invitable: [{ ...READY, allowed: false }, CLOSED] }))).toContain('Erlaube jeder einmal, dass du von hier aus einlädst. 2 Apps erlauben');
    expect(text(sheet([], 'invite'))).not.toContain('Apps');
  });

  it('shows which apps somebody has, and lets nothing be taken away that is connected', () => {
    const given: Given = { invitable: [READY, CLOSED], users: [SAM], has: [{ source_id: 2, state: 'connected' }] };
    expect(text(sheet([KOCHMA], 'person-2', given))).toContain('Apps pomale');
    const html = sheet([KOCHMA], 'person-2-apps', given);
    expect(text(html)).toContain('Welche Apps bekommt Sam?');
    expect(text(html)).toContain('pomale ist verbunden');
    expect(html.match(/<input type="checkbox"[^>]*disabled=""/g)).toHaveLength(1);
  });
});
