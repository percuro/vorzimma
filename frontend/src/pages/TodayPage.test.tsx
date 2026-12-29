import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TodayPage } from './TodayPage';
import { loadParts } from './today/lazyParts';
import { ALEX, render, SAM, text } from '../test/render';
import type { Days, DaysSource, Today, TodaySource } from '../lib/types';
import { base, CALENDAR, CAR, CHORES, HABITS, KITCHEN, MONEY, NO_HABITS, SHARED, TRAINING } from '../test/today';

const page = (sources: TodaySource[], me = SAM, tomorrow: string | null = null, days?: Days) =>
  render(<TodayPage />, [[['today'], { date: '2026-12-16', tomorrow, sources } satisfies Today], ...(days ? [[['days', '2026-12-14', '2026-12-20'], days] as [unknown[], unknown]] : [])], me);

/** From the first of these marks up to the next */
const between = (html: string, from: string, to?: string) => html.slice(html.indexOf(from), to ? html.indexOf(to, html.indexOf(from)) : undefined);
const dayOf = (html: string) => text(between(html, 'id="day-title"', '</section>'));
const board = (html: string) => text(between(html, '<div class="say"', '</section>'));
const tile = (html: string, name: string) => between(html, `aria-label="${name}"`, '</section>');
/** What has nothing to tell: a row of title and words each, instead of a tile */
const quiet = (html: string) => text(between(html, 'class="group quiet"', '</ul>'));

/** The device's clock, for the part of the day that is "now" */
const at = (hour: number) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 16, hour, 30));
};

describe('TodayPage', () => {
  // The app fetches them right after its start
  beforeAll(loadParts);
  afterEach(() => vi.useRealTimers());

  it('says what is free until payday, with a stroke for each day until then', () => {
    const html = tile(page([MONEY]), 'Finanzen');
    expect(text(html)).toContain('1.240 € frei bis zum Gehalt Rund 89 € am Tag · Als Nächstes: Strom morgen');
    expect(text(html)).not.toContain('Stand');
    // 16 to 29 December, then payday
    expect(html.match(/<i[ >]/g)).toHaveLength(15);
    expect(html.match(/class="due"/g)).toHaveLength(2);
  });

  it('says how much is missing, of when the amount is, and that there is no payday', () => {
    const free = { cents: -8_000, per_day_cents: -533, until: '2027-01-01', until_payday: false, known_on: '2026-12-09' };
    const words = text(tile(page([{ ...MONEY, money: { free, due: [] } }]), 'Finanzen'));
    expect(words).toContain('80 € zu wenig bis Monatsende Stand Mi 9.12. · Bis dahin ist nichts mehr fällig heute Do 31.12.');
    expect(words).not.toContain('am Tag');
  });

  it('says that there is no balance yet, never 0 €', () => {
    const words = text(tile(page([{ ...MONEY, money: { ...MONEY.money!, free: null } }]), 'Finanzen'));
    expect(words).toContain('Noch kein Kontostand Als Nächstes: Strom');
    expect(words).not.toContain('€');
    // Nothing is due either: that is not worth a tile
    expect(quiet(page([{ ...MONEY, money: { free: null, due: [] } }]))).toContain('Finanzen Noch kein Kontostand');
  });

  it('hides the amounts for who wants that, not what is due', () => {
    const html = tile(page([MONEY], { ...SAM, hide_amounts: true }), 'Finanzen');
    expect(text(html)).toContain('Betrag verborgen, bis zum Gehalt Als Nächstes: Strom morgen');
    expect(html).not.toMatch(/€|1\.240|89/);
    // The share of the car is an amount too; its area has it
    const car = text(tile(page([CAR], { ...SAM, hide_amounts: true }), 'Auto'));
    expect(car).toContain('Mit Alex unterwegs');
    expect(car).not.toMatch(/€|zahlst/);
  });

  it('says what is open with others and which way it goes, in words', () => {
    const html = tile(page([SHARED]), 'Geteilte Kosten');
    expect(text(html)).toMatch(/125,50\s€ bekommst du Du schuldest 4,00\s€ und ein weiterer Betrag/);
    // The mat is parted as the euros are: 125.50 of 129.50
    expect(html).toMatch(/class="mat" style="--p:96\.9\d*%"/);
    const owing = tile(page([{ ...SHARED, shared: { open: [{ cents: 400, currency: 'EUR', to_me: false }] } }]), 'Geteilte Kosten');
    expect(text(owing)).toMatch(/4,00\s€ schuldest du/);
    // One amount alone is all of it: a full circle would say nothing
    expect(owing).not.toContain('class="mat"');
  });

  it('says that everything is even, and with hidden amounts only that something is open', () => {
    expect(quiet(page([{ ...SHARED, shared: { open: [] } }]))).toContain('Geteilte Kosten Alles ausgeglichen');
    const hidden = tile(page([SHARED], { ...SAM, hide_amounts: true }), 'Geteilte Kosten');
    expect(text(hidden)).toContain('Betrag verborgen, offen');
    // Neither how much nor which way
    expect(hidden).not.toMatch(/€|125|CHF|bekommst|schuldest|class="mat/);
  });

  it('lays the day out in its parts, what has no time apart and what is behind folded', () => {
    at(15);
    const html = page([KITCHEN, CAR, CHORES, HABITS]);
    const day = dayOf(html);
    // Nothing is on in the morning: the part is left out
    expect(day).toMatch(/Der Tag Nachmittag Jetzt 14:00–18:00 Golf du fahrma öffnen Im Lauf des Tages Bad putzen/);
    expect(day).toMatch(/Gehen Abend Gulasch Abend \(kochma\) und eine weitere in machma Bei den anderen \(1\) Fahrt ohne End-km Golf · Alex/);
    expect(day).toContain('Bad putzen Wohnung · dran: Emma überfällig, seit 2 Tagen machma öffnen');
    expect(day).toContain('Lesen 10 von 20 Seiten Gehen');
    // Lunch is eaten and the teeth are cleaned
    expect(day).toMatch(/Vorbei oder erledigt \(2\) Nachmittag Linsensuppe Mittag · gegessen kochma öffnen Im Lauf des Tages Zahnseide/);
    expect(html).toContain('<details class="behind">');
    // Tomorrow's reservation is not today's
    expect(day).not.toContain('07:30');
    expect(html).toContain('<h3>Nachmittag<span class="now">Jetzt</span></h3>');
  });

  it('folds what is somebody else\'s turn, and counts only the own', () => {
    at(9);
    const [bath, bins] = CHORES.chores!.due;
    const due = [{ ...bath, mine: false }, { ...bins, mine: false }, { ...bins, id: 43, title: 'Kochen', turn_name: 'Sam', mine: true }];
    const html = page([{ ...CHORES, chores: { ...CHORES.chores!, due, due_count: 3 } }]);
    // The bins are nobody's turn, so they are everybody's
    expect(dayOf(html)).toMatch(/Im Lauf des Tages Müll raus .* Kochen .* Bei den anderen \(1\) Bad putzen/);
    // What is overdue is Emma's
    expect(board(html)).toContain('Noch 2 Dinge offen');
    expect(board(html)).not.toContain('überfällig');
    // Only Emma has something left: the day is done, and the sun still knows the household's
    const rest = page([{ ...CHORES, chores: { ...CHORES.chores!, due: due.slice(0, 1), due_count: 1 } }]);
    expect(board(rest)).toContain('Alles erledigt, Sam');
    expect(rest).toContain('class="arc" style="--k:0.5');
  });

  it('marks the part of this hour only', () => {
    at(20);
    const html = page([KITCHEN]);
    expect(html).toContain('<h3>Abend<span class="now">');
    expect(html).toContain('<h3>Nachmittag</h3>');
  });

  it('gives a meal no time of day that kochma did not name', () => {
    // kochma before 1.4.0
    const old: TodaySource = { ...KITCHEN, kitchen: { ...KITCHEN.kitchen!, meals: KITCHEN.kitchen!.meals.map((meal) => ({ ...meal, daytime: null })) } };
    const words = text(page([old]));
    expect(words).toContain('Der Tag Im Lauf des Tages Gulasch');
    expect(words).not.toContain('Nachmittag');
  });

  it('ticks a habit off right in the day, and says which are done', () => {
    const html = page([HABITS]);
    expect(html.match(/<button type="button" class="row" aria-pressed="false" data-tick="h2-2[12]"/g)).toHaveLength(2);
    expect(html).toContain('<button type="button" class="row done" aria-pressed="true" data-tick="h2-23"');
    // An amount that is partly there
    expect(html).toContain('class="tick part" style="--p:50%"');
    // pomale did not name it: only shown
    const nameless: TodaySource = { ...HABITS, habits: { ...HABITS.habits!, items: HABITS.habits!.items.map((item) => ({ ...item, id: null })) } };
    expect(page([nameless])).not.toContain('data-tick');
  });

  it('names the next thing with an hour large, with how long it is until then', () => {
    at(9);
    const words = board(page([CHORES, HABITS, CALENDAR, CAR]));
    // The car at two comes before the dentist at three; shopping is not counted
    expect(words).toContain('Guten Morgen, Sam 14:00 Golf in 4 h 30 min');
    expect(words).toContain('Noch 5 Dinge offen, eines davon überfällig.');
    expect(board(page([CALENDAR]))).toContain('15:00 Zahnarzt in 5 h 30 min · Hauptplatz 1');
    at(16);
    // What has begun is no longer the next thing
    expect(board(page([CALENDAR]))).not.toContain('Zahnarzt');
  });

  it('leads with a meal of these hours, then with what is open, then with nothing', () => {
    at(18);
    expect(board(page([KITCHEN, HABITS]))).toContain('Gulasch Essen · Abend Noch 2 Dinge offen.');
    at(9);
    // The evening is far away: what is open says it, and says it once
    const open = board(page([KITCHEN, CHORES]));
    expect(open).toContain('Noch 3 Dinge offen eines davon überfällig');
    expect(open.match(/offen/g)).toHaveLength(1);
    const html = page([{ ...HABITS, habits: NO_HABITS }]);
    expect(html).not.toContain('day-title');
    expect(board(html)).toBe('Alles erledigt, Sam Nichts mehr offen');
  });

  it('does not say that nothing is open while an app is silent', () => {
    const words = board(page([{ ...HABITS, status: 'error', reason: 'timeout', habits: null }]));
    expect(words).toContain('Mittwoch, 16. Dezember');
    expect(words).toContain('Eine App konnte gerade nichts sagen.');
    expect(words).not.toContain('Nichts mehr offen');
  });

  it('lets the sun shine by how much of the day is done', () => {
    at(14);
    // 1 of 3 habits, 1 of 4 chores
    expect(page([CHORES, HABITS, KITCHEN])).toMatch(/class="arc" style="--k:0\.2857/);
    expect(page([KITCHEN])).toContain('class="arc" style="--k:0"');
    expect(page([KITCHEN])).toContain('class="sun"');
    at(23);
    expect(page([KITCHEN])).not.toContain('class="sun"');
    expect(page([KITCHEN])).toContain('class="moon"');
  });

  it('gives what is not of the day its tile, each leading to its area', () => {
    at(12);
    const html = page([KITCHEN, HABITS, CHORES, CAR, TRAINING, MONEY, SHARED]);
    expect([...html.matchAll(/class="cover"[^>]*href="([^"]*)"/g)].map(([, to]) => to)).toEqual(['/areas/food?show=shopping', '/areas/money', '/areas/car', '/areas/training', '/areas/money']);
    expect(html).toContain('aria-label="Einkauf: Einzelheiten zeigen"');
    expect(text(tile(html, 'Einkauf'))).toContain('7 Dinge Milch Brot Läuft ab: Joghurt morgen');
    expect(text(tile(html, 'Auto'))).toMatch(/Mit Alex unterwegs −23,50\s€ zahlst du noch/);
    // Meals, tasks and habits stand in the day, which comes first
    for (const name of ['Essen', 'Aufgaben', 'Gewohnheiten']) expect(html).not.toContain(`aria-label="${name}"`);
    expect(html.indexOf('id="day-title"')).toBeLessThan(html.indexOf('class="tiles"'));
  });

  it('says who has the car: a trip that is open comes before the calendar', () => {
    at(12);
    const car = (change: Partial<NonNullable<TodaySource['car']>>) => text(tile(page([{ ...CAR, car: { ...CAR.car!, ...change } }]), 'Auto'));
    expect(car({})).toContain('Mit Alex unterwegs');
    expect(car({})).toContain('Alex, noch unterwegs du, 14:00–18:00');
    expect(car({ open_trips: [] })).toContain('Frei bis 14:00');
    // Nothing today: a row does, with the next reservation
    const free = (change: Partial<NonNullable<TodaySource['car']>>) => quiet(page([{ ...CAR, car: { ...CAR.car!, open_trips: [], ...change } }]));
    expect(free({ reservations: [], reservations_count: 0 })).toMatch(/Auto Frei$/);
    expect(free({ reservations: CAR.car!.reservations.slice(1) })).toMatch(/Auto Frei · morgen 07:30 Alex$/);
    // Nothing in the calendar, but a trip is open: not free
    expect(car({ reservations: [], reservations_count: 0 })).not.toContain('Frei');
    expect(car({ balance: { cents: 0, currency: 'EUR' } })).toContain('Dein Saldo ist ausgeglichen.');
    at(15);
    expect(car({ open_trips: [] })).toContain('Für dich bis 18:00');
  });

  it('shows tomorrow from the evening on: meals, what falls due, the car', () => {
    at(19);
    const kitchen: TodaySource = { ...KITCHEN, tomorrow: { meals: [{ slot: 'Abend', title: 'Krautfleckerl', kind: 'recipe', done: false, path: '/g/4/recipes/9', daytime: 'evening' }], chores: null, chores_count: 0 } };
    const chores: TodaySource = { ...CHORES, tomorrow: { meals: null, chores: [{ id: 50, due_on: '2026-12-17', title: 'Biomüll', list: 'Wohnung', overdue_days: 0, turn_name: 'Sam', mine: null, path: '/g/2/tasks/50' }], chores_count: 3 } };
    const html = page([kitchen, chores, CAR], SAM, '2026-12-17');
    const pane = text(between(html, 'id="tomorrow-title"', '</section>'));
    expect(pane).toMatch(/Morgen: Donnerstag, 17\. Dezember Krautfleckerl Abend kochma öffnen Biomüll Wohnung · dran: Sam machma öffnen 07:30 – Fr 18\.12\. 09:00 Golf · Alex \(fahrma\) und 2 weitere/);
    expect(html).toContain('href="https://kochma.example.org/g/4/recipes/9?via=provider&amp;from=home"');
    // Before the evening, and while no app knows anything, there is no such pane
    expect(page([kitchen, chores, CAR])).not.toContain('tomorrow-title');
    expect(page([HABITS], SAM, '2026-12-17')).not.toContain('tomorrow-title');
  });

  it('puts events into the day: with a time in its part, the whole day without one', () => {
    at(9);
    const html = page([CALENDAR]);
    const day = dayOf(html);
    expect(day).toMatch(/Im Lauf des Tages.*Ferien.*ganztägig, bis Fr 18\.12\. · Familie.*Nachmittag.*Zahnarzt.*15:00–15:30 · Hauptplatz 1 · Familie/);
    // Tomorrow's event is not today's
    expect(day).not.toContain('Biomüll');
    // Its events are the day's: no tile, and no page to open
    expect(html).not.toContain('aria-label="Termine"');
    expect(html).not.toContain('href=""');
  });

  it('puts tomorrow\'s events into the pane for tomorrow', () => {
    at(19);
    const out = text(page([CALENDAR], SAM, '2026-12-17'));
    expect(out).toMatch(/Morgen: Donnerstag, 17\. Dezember.*Ferien.*Biomüll/);
  });

  it('says why a calendar cannot be read, and what helps', () => {
    const broken: TodaySource = { ...CALENDAR, status: 'error', reason: 'moved', calendar: null };
    expect(text(page([broken], ALEX))).toMatch(/„Familie“ ist umgezogen.*In der Verwaltung eintragen/);
    expect(text(page([broken]))).toContain('Erneut versuchen');
  });

  it('opens the entry itself where the app has a page for it', () => {
    const html = page([CAR, CHORES, KITCHEN]);
    expect(html).toContain('href="https://apps.example.org/g/3/reservation/31?from=home"');
    expect(html).toContain('href="https://apps.example.org/g/3/trip/512?from=home"');
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
    expect(html).toContain('href="https://kochma.example.org/g/4/recipes/7?via=provider&amp;from=home"');
    // The note in kochma has no recipe: a row to read. The reservation, the trip, two chores and the soup are links
    expect(html.match(/<a class="row/g)).toHaveLength(5);
  });

  it('shows two days back and four ahead, with what the week knows of them', () => {
    const week: DaysSource = { id: 2, kind: 'pomale', name: 'pomale', open_url: '', status: 'ok', reason: null, needs_version: null, events: [], meals: [], tasks: [], car: [], habits: [{ date: '2026-12-15', due: 4, done: 3 }] } as unknown as DaysSource;
    const html = between(page([HABITS], SAM, null, { sources: [week] } as unknown as Days), 'class="days"', 'class="leaf"');
    expect(html.match(/<button/g)).toHaveLength(7);
    expect(text(html)).toContain('Di 15, Dienstag, 15. Dezember, 3 von 4 erledigt');
    expect(html).toContain('aria-pressed="true" aria-current="date"');
    expect(text(html)).toContain('Heute 16, Mittwoch, 16. Dezember, 1 von 3 erledigt');
  });

  it('asks for a missing key in the profile, in a row of its own', () => {
    const html = page([{ ...base, id: 3, kind: 'pomale', name: 'pomale', key_holder: 'person', status: 'unconfigured', reason: 'no_key' }]);
    const row = between(html, 'id="faults-title"', '</section>');
    expect(text(row)).toContain('Hier fehlt etwas Gewohnheiten nicht verbunden');
    expect(row).toContain('href="/profile?open=app-3"');
    // No tile, but the app itself can be opened
    expect(html).not.toContain('class="cover"');
    expect(row).toContain('href="https://apps.example.org/?from=home"');
  });

  it('keeps the other apps when one does not answer', () => {
    const html = page([{ ...KITCHEN, status: 'error', reason: 'timeout', kitchen: null }, HABITS]);
    const words = text(html);
    expect(words).toContain('Essen und Einkauf');
    expect(words).toContain('kochma antwortet gerade nicht.');
    expect(words).toContain('Erneut versuchen');
    expect(words).toContain('Lesen');
    expect(words).toContain('Eine App konnte gerade nichts sagen.');
  });

  it('says plainly when an app has no preview yet', () => {
    const html = text(page([{ ...base, id: 4, kind: 'machma', name: 'machma', key_holder: null, status: 'unconfigured', reason: 'no_data' }]));
    expect(html).toContain('Aufgaben');
    expect(html).toContain('Diese App liefert noch keine Vorschau.');
  });

  it('lets everybody connect an app for which the household has no key', () => {
    const missing: TodaySource = { ...KITCHEN, status: 'unconfigured', reason: 'no_household_key', kitchen: null };
    for (const me of [SAM, ALEX]) {
      expect(page([missing], me)).not.toContain('href="/admin');
      expect(text(page([missing], me))).toContain('Verbinde kochma, dann stehen deine Sachen hier. Im Profil verbinden');
    }
  });

  it('points an admin to the apps when there are none', () => {
    expect(page([], ALEX)).toContain('href="/admin?open=add"');
    expect(text(page([]))).toContain('Noch sind keine Apps eingetragen.');
  });
});
