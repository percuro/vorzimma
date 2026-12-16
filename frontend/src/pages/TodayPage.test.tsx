import { describe, expect, it } from 'vitest';
import { TodayPage } from './TodayPage';
import { ALEX, render, SAM, text } from '../test/render';
import type { Today, TodaySource } from '../lib/types';

const base = { public_url: 'https://apps.example.org', open_url: 'https://apps.example.org', habits: null, kitchen: null, reason: null } as const;

const KITCHEN: TodaySource = {
  ...base,
  id: 1,
  kind: 'kochma',
  name: 'kochma',
  public_url: 'https://kochma.example.org',
  // Logs in through the same provider: opened logged in
  open_url: 'https://kochma.example.org/?via=provider',
  key_holder: 'household',
  status: 'ok',
  kitchen: {
    meals: [
      { slot: 'Mittag', title: 'Linsensuppe', kind: 'recipe', done: true },
      { slot: 'Abend', title: 'Gulasch', kind: 'recipe', done: false },
    ],
    shopping: ['Milch', 'Brot'],
    shopping_count: 7,
    expiring: [{ name: 'Joghurt', best_before: '2026-12-17', leftovers: false }],
    expiring_count: 1,
  },
};

const HABITS: TodaySource = {
  ...base,
  id: 2,
  kind: 'pomale',
  name: 'pomale',
  key_holder: 'person',
  status: 'ok',
  habits: { due: 3, done: 1, open: [{ name: 'Lesen', progress: '10 / 20 Seiten' }, { name: 'Gehen', progress: null }], open_count: 2, message: '' },
};

const page = (sources: TodaySource[], me = SAM) =>
  render(<TodayPage />, [[['today'], { date: '2026-12-16', sources } satisfies Today]], me);

describe('TodayPage', () => {
  it('sums up the day in one sentence', () => {
    const html = text(page([KITCHEN, HABITS]));
    expect(html).toContain('Sam');
    // In the order of the apps
    expect(html).toContain('Heute noch offen: 7 Dinge auf der Einkaufsliste und 2 Gewohnheiten.');
    expect(html).toContain('Als Nächstes gibt es Gulasch.');
  });

  it('shows what each app says, with a way into it', () => {
    const html = page([KITCHEN, HABITS]);
    expect(html).toContain('href="https://kochma.example.org/?via=provider"');
    expect(html).toContain('kochma öffnen');
    const words = text(html);
    expect(words).toContain('Essen und Einkauf');
    expect(words).toContain('Linsensuppe');
    expect(words).toContain('Milch, Brot und 5 weitere');
    expect(words).toContain('Läuft ab: Joghurt morgen');
    expect(words).toContain('Gewohnheiten 1 von 3');
    expect(words).toContain('Lesen 10 / 20 Seiten');
  });

  it('asks for a missing key in the profile', () => {
    const html = page([{ ...base, id: 3, kind: 'pomale', name: 'pomale', key_holder: 'person', status: 'unconfigured', reason: 'no_key' }]);
    expect(text(html)).toContain('Schlüssel fehlt');
    expect(html).toContain('href="/profile#keys"');
  });

  it('keeps the other apps when one does not answer', () => {
    const html = text(page([{ ...KITCHEN, status: 'error', reason: 'timeout', kitchen: null }, HABITS]));
    expect(html).toContain('kochma antwortet gerade nicht.');
    expect(html).toContain('Erneut versuchen');
    expect(html).toContain('Lesen');
    expect(html).toContain('Eine App konnte gerade nichts sagen.');
  });

  it('says plainly when an app has no preview yet', () => {
    const html = text(page([{ ...base, id: 4, kind: 'machma', name: 'machma', key_holder: null, status: 'unconfigured', reason: 'no_data' }]));
    expect(html).toContain('Aufgaben');
    expect(html).toContain('Diese App liefert noch keine Vorschau.');
  });

  it('sends people without admin rights to the admins for household settings', () => {
    const missing: TodaySource = { ...KITCHEN, status: 'unconfigured', reason: 'no_household_key', kitchen: null };
    expect(page([missing])).not.toContain('href="/admin?tab=apps"');
    expect(text(page([missing]))).toContain('Die Verwaltung dieser Instanz trägt sie ein.');
  });

  it('points an admin to the apps when there are none', () => {
    expect(page([], ALEX)).toContain('href="/admin?tab=apps"');
    expect(text(page([]))).toContain('Noch sind keine Apps eingetragen.');
  });
});
