import { describe, expect, it } from 'vitest';
import { CalendarPage } from './CalendarPage';
import { WeekTable } from './days/WeekTable';
import { Month } from './days/Month';
import { render, SAM, text } from '../test/render';
import { de } from '../i18n/de';
import { dayItems } from '../lib/dayItems';
import { createFormat } from '../lib/format';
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
const DAYS = { date: '2026-12-16', start: '2026-12-14', end: '2026-12-20' };
const week = (sources: DaysSource[]) => render(<CalendarPage />, [answer(DAYS.start, DAYS.end, sources)], SAM);
const table = (sources: DaysSource[]) => render(<WeekTable days={{ ...DAYS, sources }} />, [], SAM);
/** The text of each day of the list */
const listed = (html: string) => html.slice(html.indexOf('<ol')).split(/<li(?= class="(?:now|past)"| aria-current|><h2)/).slice(1).map((day) => text(`<li${day}`));
/** The rows of an area of the table, each as the text of its cells */
const rows = (html: string, area: string) =>
  html.split('<tbody>').slice(1).find((body) => body.includes(`<span class="name">${area}</span>`))!
    .split('<tr').slice(1).map((row) => row.split('<td').slice(1).map((cell) => text(`<td${cell}`)));

describe('CalendarPage, a week', () => {
  it('puts what every app says on its day, in the order of the day', () => {
    const html = week(ALL);
    expect(text(html)).toMatch(/Kalender 14\.\s?(–|bis)\s?20\. Dezember · KW 51/);
    const days = listed(html);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatch(/Montag, 14\. Dezember.*Gulasch \(kochma, erledigt\)/);
    expect(days[2]).toMatch(/Zahnarzt \(Familie\) 08:00.*Golf: du \(fahrma\) 14:00–18:00.*Reste.*Bad putzen \(machma\) überfällig/);
    expect(days[3]).toMatch(/Donnerstag, 17\. Dezember.*Nichts eingetragen\./);
    // Over several days: from, all day, until; an event stands beside the name of the day
    expect(days[4]).toMatch(/Golf: Alex ab 20:00/);
    expect(days[5]).toMatch(/19 (Golf: Alex ganztägig · Ferien|Ferien · Golf: Alex ganztägig)$/);
    expect(days[6]).toMatch(/Golf: Alex bis 09:00.*Fenster.*Blumen/);
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
    expect(html.match(/aria-current="date"/g)).toHaveLength(1);
  });

  it('counts the week: what repeats once, and only what an app can count', () => {
    expect(text(week(ALL))).toMatch(/Aufgaben 1 von 3 Gewohnheiten 11 von 12 Auto 1 Fahrt/);
    expect(text(week([KOCHMA]))).not.toMatch(/ von \d/);
  });

  it('side by side: a row per area with its number, an entry over several days as one strip', () => {
    const html = table(ALL);
    expect(html.match(/scope="col"/g)).toHaveLength(7);
    expect(html.match(/aria-current="date"/g)).toHaveLength(1);
    expect([...html.matchAll(/class="name">([^<]+)/g)].map((found) => found[1])).toEqual(['Termine', 'Essen', 'Auto', 'Aufgaben', 'Gewohnheiten']);
    expect(text(html)).toMatch(/Auto 1 Fahrt.*Aufgaben 1 von 3.*Gewohnheiten 11 von 12/);
    // Five free days, then the holidays on Saturday and Sunday, and that they go on
    const [holidays, single] = rows(html, 'Termine');
    expect(holidays).toEqual(['', '', '', '', '', 'Ferien bis Mi 6.1. (Familie)']);
    expect(single).toEqual(['', '', '08:00 Zahnarzt (Familie)', '', '', '', '']);
    expect(rows(html, 'Auto')[0]).toEqual(['', '', '', '', 'Golf: Alex 20:00 – So 20.12. 09:00 (fahrma)']);
    expect(html).toContain('<td colSpan="3"><span class="run car starts ends">');
    expect(html).toContain('<td colSpan="2"><span class="run calendar starts">');
    expect(rows(html, 'Aufgaben')[0]).toEqual(['', 'Müll (machma, erledigt)', 'Bad putzen überfällig (machma)', '', '', '', 'Fenster (machma) Blumen (machma)']);
    expect(rows(html, 'Gewohnheiten')[0]).toEqual(['5 von 6', '6 von 6', '', '', '', '', '']);
  });

  it('names the meal of the day only where there are several', () => {
    expect(rows(table([KOCHMA]), 'Essen')[0][0]).toBe('Gulasch (kochma, erledigt)');
    const lunch = { ...KOCHMA.meals[0], slot: 'Mittag', title: 'Suppe', daytime: 'midday' as const };
    expect(rows(table([{ ...KOCHMA, meals: [lunch, ...KOCHMA.meals] }]), 'Essen')[0][0]).toBe('Mittag Suppe (kochma, erledigt) Abend Gulasch (kochma, erledigt)');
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

describe('CalendarPage, a month', () => {
  const page = (month: DaysSource[], ahead: DaysSource[] = []) =>
    render(<CalendarPage />, [answer('2026-12-01', '2026-12-31', month), answer('2026-12-17', '2027-02-14', ahead)], SAM, '/calendar?view=month');

  it('shows the month with its days, today chosen and in full', () => {
    const html = page(ALL);
    expect(text(html)).toContain('Dezember 2026');
    // 1 December 2026 is a Tuesday and the 31st a Thursday: one empty cell before, three after
    expect(html.match(/<span class="none"><\/span>/g)).toHaveLength(4);
    expect(html).toContain('<span class="sr-only">Mittwoch, 16. Dezember, 4 Einträge </span>');
    expect(html).toContain('<span class="sr-only">Freitag, 25. Dezember, 1 Eintrag </span>');
    expect(html).toContain('<span class="sr-only">Dienstag, 1. Dezember </span>');
    // The day, and the view above it
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    const day = text(html.slice(html.indexOf('id="chosen-title"')));
    expect(day).toMatch(/Zahnarzt 08:00–08:30 · Hauptplatz 1 · Familie.*Golf: du 14:00–18:00.*Bad putzen Wohnung · dran: Sam · seit 2 Tagen/);
  });

  it('has a dot for each kind of thing on a narrow screen, names on a wide one', () => {
    const items = dayItems({ date: '2026-12-16', start: '2026-12-01', end: '2026-12-31', sources: ALL }, de, createFormat('de'));
    const month = (lines: number) => render(<Month of="2026-12-01" chosen="2026-12-16" items={items} lines={lines} onChoose={() => {}} />, [], SAM);
    const cell = (html: string, day: number) => html.split('<button').find((button) => button.includes(`<span class="nr" aria-hidden="true">${day}</span>`))!;
    expect(cell(month(0), 16)).toContain('<i class="dot calendar"></i><i class="dot car"></i><i class="dot chores"></i>');
    const large = month(3);
    // What does not fit is counted; what has to be there for stands before the meal
    expect(text(cell(large, 16))).toMatch(/16 Zahnarzt Golf: du \+2$/);
    expect(text(cell(month(4), 16))).toMatch(/16 Zahnarzt Golf: du Bad putzen Reste$/);
    // One strip per week, drawn by its first day, open where it goes on
    expect(cell(large, 18)).toContain('class="line run car starts ends" style="--n:3"');
    expect(cell(large, 19)).toContain('<i class="line"></i><i class="line run calendar starts" style="--n:2"');
    expect(text(cell(large, 20))).toMatch(/20 \+2$/);
    expect(cell(large, 21)).toContain('class="line run calendar" style="--n:7"');
  });

  it('lists what is coming up: of what repeats the next time, no meals', () => {
    const bins = (day: string) => ({ title: 'Biomüll', location: null, starts_on: day, ends_on: day, starts_at: null, ends_at: null });
    const html = page([KOCHMA], [KOCHMA, MACHMA, { ...TERMINE, events: [...TERMINE.events.slice(1), bins('2026-12-17'), bins('2026-12-24')] }]);
    const soon = text(html.slice(html.indexOf('id="soon-title"')));
    expect(soon).toMatch(/Biomüll Do 17\.12\..*morgen.*Ferien.*in 3 Tagen.*Fenster.*in 4 Tagen/);
    expect(soon.match(/Biomüll/g)).toHaveLength(1);
    expect(soon).not.toMatch(/Gulasch|Blumen/);
  });
});
