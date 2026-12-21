import { describe, expect, it } from 'vitest';
import { WeekPage } from './WeekPage';
import { PlannerPage } from './PlannerPage';
import { render, SAM, text } from '../test/render';
import type { Days, DaysSource } from '../lib/types';

const base: Omit<DaysSource, 'id' | 'kind' | 'name'> = {
  open_url: 'https://apps.example.org', key_holder: 'household', status: 'ok', reason: null, needs_version: null,
  meals: [], tasks: [], reservations: [], trips: null, events: [], sessions: [], habits: [],
};

const KOCHMA: DaysSource = {
  ...base, id: 1, kind: 'kochma', name: 'kochma', open_url: 'https://kochma.example.org',
  meals: [
    { day: '2026-12-14', slot: 'Abend', title: 'Gulasch', kind: 'recipe', done: true, path: '/g/4/recipes/7', daytime: 'evening' },
    { day: '2026-12-16', slot: 'Abend', title: null, kind: 'leftovers', done: false, path: null, daytime: 'evening' },
  ],
};
const task = { list: 'Wohnung', done: false, overdue_days: 0, name: null, expected: false, path: null };
const MACHMA: DaysSource = {
  ...base, id: 2, kind: 'machma', name: 'machma',
  tasks: [
    { ...task, day: '2026-12-15', title: 'Müll', list: null, done: true, name: 'Emma' },
    { ...task, day: '2026-12-16', title: 'Bad putzen', overdue_days: 2, name: 'Sam', path: '/g/2/tasks/41' },
    { ...task, day: '2026-12-20', title: 'Fenster' },
    { ...task, day: '2026-12-20', title: 'Blumen', expected: true },
  ],
};
const FAHRMA: DaysSource = {
  ...base, id: 3, kind: 'fahrma', name: 'fahrma', trips: 1,
  reservations: [
    { car: 'Golf', starts_at: '2026-12-16T14:00:00', ends_at: '2026-12-16T18:00:00', name: 'Sam', mine: true, path: '/g/3/reservation/31' },
    { car: 'Golf', starts_at: '2026-12-18T20:00:00', ends_at: '2026-12-20T09:00:00', name: 'Alex', mine: false, path: null },
  ],
};
const POMALE: DaysSource = {
  ...base, id: 4, kind: 'pomale', name: 'pomale', key_holder: 'person',
  habits: [{ date: '2026-12-14', due: 6, done: 5 }, { date: '2026-12-15', due: 6, done: 6 }],
};
const TERMINE: DaysSource = {
  ...base, id: 5, kind: 'calendar', name: 'Familie', open_url: '',
  events: [
    { title: 'Zahnarzt', location: 'Hauptplatz 1', starts_on: '2026-12-16', ends_on: '2026-12-16', starts_at: '2026-12-16T08:00:00', ends_at: '2026-12-16T08:30:00' },
    { title: 'Ferien', location: null, starts_on: '2026-12-19', ends_on: '2027-01-06', starts_at: null, ends_at: null },
  ],
};
const ALL = [KOCHMA, MACHMA, FAHRMA, POMALE, TERMINE];

const answer = (start: string, end: string, sources: DaysSource[]): [readonly unknown[], unknown] =>
  [['days', start, end], { date: '2026-12-16', start, end, sources } satisfies Days];
const week = (sources: DaysSource[]) => render(<WeekPage />, [answer('2026-12-14', '2026-12-20', sources)], SAM);
/** The text of each day of the strip */
const columns = (html: string) => html.slice(html.indexOf('<ol'), html.indexOf('</ol>')).split('<li').slice(1).map((day) => text(`<li${day}`));

describe('WeekPage', () => {
  it('puts what every app says on its day, in the order of the day', () => {
    const html = week(ALL);
    expect(text(html)).toMatch(/Woche 14\.\s?(–|bis)\s?20\. Dezember · KW 51/);
    const days = columns(html);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatch(/Montag, 14\. Dezember.*Gulasch \(kochma, erledigt\)/);
    expect(days[2]).toMatch(/08:00 Zahnarzt.*14:00–18:00 du.*Reste.*Bad putzen \(machma\) überfällig/);
    // Over several days: from, all day, until
    expect(days[4]).toContain('ab 20:00 Alex');
    expect(days[5]).toMatch(/ganztägig Alex.*Ferien/);
    expect(days[6]).toMatch(/bis 09:00 Alex.*Ferien.*Fenster.*Blumen/);
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
    expect(html.match(/aria-current="date"/g)).toHaveLength(1);
  });

  it('counts the week: what repeats once, and only what an app can count', () => {
    const out = text(week(ALL));
    expect(out).toMatch(/Aufgaben 1 von 3 Auto 1 Fahrt Gewohnheiten 11 von 12/);
    expect(text(week([KOCHMA]))).not.toMatch(/ von \d/);
  });

  it('says which app is too old and which does not answer', () => {
    const old: DaysSource = { ...KOCHMA, status: 'error', reason: 'too_old', needs_version: '1.5.0', meals: [] };
    const down: DaysSource = { ...FAHRMA, status: 'error', reason: 'timeout', reservations: [], trips: null };
    const out = text(week([old, down, MACHMA]));
    expect(out).toContain('kochma sagt hier erst ab Version 1.5.0 etwas.');
    expect(out).toContain('Fehlt hier: fahrma.');
    expect(out).toContain('Erneut versuchen');
    // Another try does not make an app younger
    expect(text(week([old]))).not.toContain('Erneut versuchen');
  });
});

describe('PlannerPage', () => {
  const page = (month: DaysSource[], ahead: DaysSource[] = []) =>
    render(<PlannerPage />, [answer('2026-12-01', '2026-12-31', month), answer('2026-12-17', '2027-02-14', ahead)], SAM);

  it('shows the month with its days, today chosen and in full', () => {
    const html = page(ALL);
    expect(text(html)).toContain('Dezember 2026');
    // 1 December 2026 is a Tuesday: one empty cell before it
    expect(html.match(/<span><\/span>/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Mittwoch, 16. Dezember, 4 Einträge"');
    expect(html).toContain('aria-label="Freitag, 25. Dezember, 1 Eintrag"');
    expect(html).toContain('aria-label="Dienstag, 1. Dezember"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    const day = text(html.slice(html.indexOf('id="chosen-title"')));
    expect(day).toMatch(/Zahnarzt 08:00–08:30 · Hauptplatz 1 · Familie.*Golf: du 14:00–18:00.*Bad putzen Wohnung · dran: Sam · seit 2 Tagen/);
  });

  it('lists what is coming up: of what repeats the next time, no meals', () => {
    const bins = (day: string) => ({ title: 'Biomüll', location: null, starts_on: day, ends_on: day, starts_at: null, ends_at: null });
    const html = page([KOCHMA], [KOCHMA, MACHMA, { ...TERMINE, events: [...TERMINE.events.slice(1), bins('2026-12-17'), bins('2026-12-24')] }]);
    const soon = text(html.slice(html.indexOf('id="soon-title"')));
    expect(soon).toMatch(/Biomüll Donnerstag, 17\. Dezember.*morgen.*Ferien.*in 3 Tagen.*Fenster.*in 4 Tagen/);
    expect(soon.match(/Biomüll/g)).toHaveLength(1);
    expect(soon).not.toMatch(/Gulasch|Blumen/);
  });
});
