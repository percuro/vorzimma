import { describe, expect, it } from 'vitest';
import { TasksPage } from './TasksPage';
import { ALEX, render, SAM, text } from '../test/render';
import type { Today, TodaySource } from '../lib/types';
import { base, CAR, CHORES, HABITS, KITCHEN } from '../test/today';

const page = (sources: TodaySource[], me = SAM) =>
  render(<TasksPage />, [[['today'], { date: '2026-12-16', tomorrow: null, sources } satisfies Today]], me);

describe('TasksPage', () => {
  it('lists what is open in all apps, the overdue first', () => {
    const words = text(page([KITCHEN, HABITS, CHORES, CAR]));
    expect(words).toContain('Alles Offene aus allen Apps. Abgehakt wird dort.');
    const late = words.indexOf('Überfällig');
    const today = words.indexOf('Heute', late);
    expect(late).toBeGreaterThan(-1);
    expect(words.indexOf('Bad putzen Wohnung · dran: Emma · seit 2 Tagen')).toBeGreaterThan(late);
    expect(words.indexOf('Bad putzen')).toBeLessThan(today);
    expect(words.indexOf('Müll raus Wohnung')).toBeGreaterThan(today);
    expect(words).toContain('Einkaufen 7 Dinge auf der Einkaufsliste');
    expect(words).toContain('Lesen 10 / 20 Seiten');
    expect(words).toContain('Fahrt ohne End-km Golf · Alex · seit Di 15.12.');
    // machma sent two of three
    expect(words).toContain('und eine weitere in machma');
  });

  it('opens the app a row comes from', () => {
    const html = page([CHORES, HABITS]);
    expect(html).toContain('href="https://apps.example.org/?from=home"');
    expect(text(html)).toContain('machma öffnen');
  });

  it('opens the entry itself where the app names it', () => {
    const html = page([CHORES, CAR, KITCHEN]);
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
    expect(html).toContain('href="https://apps.example.org/g/3/trip/512?from=home"');
    expect(html).toContain('href="https://kochma.example.org/g/4/shopping?via=provider&amp;from=home"');
    // "and one more in machma" has no entry to open: the app's page
    expect(html).toContain('href="https://apps.example.org/?from=home"');
  });

  it('offers a filter per app once two apps have something open', () => {
    expect(page([CHORES, HABITS])).toContain('aria-pressed="true">Alle</button>');
    expect(page([CHORES])).not.toContain('aria-pressed');
  });

  it('says when nothing is open, and which apps could not be read', () => {
    const done: TodaySource = { ...HABITS, habits: { due: 2, done: 2, open: [], open_count: 0, message: '', last_days: [] } };
    const down: TodaySource = { ...KITCHEN, status: 'error', reason: 'timeout', kitchen: null };
    const words = text(page([done, down]));
    expect(words).toContain('Heute ist nichts mehr offen.');
    expect(words).toContain('Fehlt hier: kochma. Auf „Heute“ steht, warum.');
    // An app without a preview is not missing
    expect(text(page([done, { ...base, id: 4, kind: 'machma', name: 'machma', key_holder: null, status: 'unconfigured', reason: 'no_data' }]))).not.toContain('Fehlt hier');
  });

  it('points an admin to the apps when there are none', () => {
    expect(page([], ALEX)).toContain('href="/admin?tab=apps"');
  });
});
