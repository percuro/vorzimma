import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayPage } from './TodayPage';
import { DetailSheet, ShoppingSheet } from './today/Sheets';
import { ALEX, render, SAM, text } from '../test/render';
import type { Days, DaysSource, Today, TodaySource } from '../lib/types';
import { base, CALENDAR, CAR, CHORES, HABITS, KITCHEN, NO_HABITS , TRAINING } from '../test/today';

// A sheet is a portal into the page; here it is rendered in its place
vi.stubGlobal('document', { body: null });
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (children: ReactElement) => children }));

const page = (sources: TodaySource[], me = SAM, tomorrow: string | null = null, days?: Days) =>
  render(<TodayPage />, [[['today'], { date: '2026-12-16', tomorrow, sources } satisfies Today], ...(days ? [[['days', '2026-12-14', '2026-12-20'], days] as [unknown[], unknown]] : [])], me);

/** From the first of these marks up to the next */
const between = (html: string, from: string, to?: string) => html.slice(html.indexOf(from), to ? html.indexOf(to, html.indexOf(from)) : undefined);
const dayOf = (html: string) => text(between(html, 'id="day-title"', '</section>'));
const tile = (html: string, name: string) => between(html, `aria-label="${name}"`, '</section>');

/** The device's clock, for the part of the day that is "now" */
const at = (hour: number) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 16, hour, 30));
};

describe('TodayPage', () => {
  afterEach(() => vi.useRealTimers());

  it('lays the day out in its parts, what has no time apart', () => {
    at(15);
    const html = page([KITCHEN, CAR, CHORES, HABITS]);
    const day = dayOf(html);
    // Nothing is on in the morning: the part is left out. Lunch stands before the reservation at two
    expect(day).toMatch(/Der Tag Nachmittag Jetzt Linsensuppe Mittag · gegessen kochma öffnen 14:00–18:00 Golf du fahrma öffnen Abend Gulasch Abend \(kochma\) Ohne Uhrzeit Fahrt ohne End-km/);
    expect(day).toContain('Bad putzen Wohnung · dran: Emma überfällig, seit 2 Tagen machma öffnen');
    // Habits of the day, the done one too
    expect(day).toContain('Lesen 10 von 20 Seiten Gehen Zahnseide');
    // Tomorrow's reservation is not today's
    expect(day).not.toContain('07:30');
    // What machma cut off
    expect(day).toContain('und eine weitere in machma');
    expect(html).toContain('<h3>Nachmittag<span class="now">Jetzt</span></h3>');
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
    expect(words).toContain('Der Tag Ohne Uhrzeit Linsensuppe');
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

  it('counts habits and chores on the dial, an arc for each', () => {
    const html = page([CHORES, HABITS, KITCHEN]);
    // 1 of 3 habits, 1 of 4 chores; shopping is not counted
    expect(text(html)).toContain('2 von 7 erledigt');
    const lines = [...between(html, 'class="ring"', '</svg>').matchAll(/<line( class="lit")?/g)];
    // 84 marks less a gap before each of the 7 arcs, two arcs of eleven lit
    expect([lines.length, lines.filter((line) => line[1]).length]).toEqual([77, 22]);
  });

  it('says so when everything is done, and leaves an empty day out', () => {
    const html = page([{ ...HABITS, habits: NO_HABITS }]);
    expect(html).not.toContain('day-title');
    expect(text(html)).toContain('Alles erledigt, Sam');
    expect(text(html)).toContain('Heute ist nichts mehr offen.');
  });

  it('draws the week of the habits, a row for each', () => {
    const last_days = [4, 2, 3, 3, 1, 4, 1].map((done, index) => ({ date: `2026-12-${10 + index}`, due: index === 6 ? 3 : 4, done }));
    const html = tile(page([{ ...HABITS, habits: { ...HABITS.habits!, last_days } }]), 'Gewohnheiten');
    expect(html.match(/<i /g)).toHaveLength(21);
    // Not due on that day: not a miss
    expect(html.match(/<i class="off"/g)).toHaveLength(1);
    expect(text(html)).toContain('Erledigte Gewohnheiten der letzten sieben Tage: Do 4 von 4, Fr 2 von 4, Sa 3 von 4, So 3 von 4, Mo 1 von 4, Di 4 von 4, Mi 1 von 3.');
    // An older pomale only counts its days
    const old = tile(page([{ ...HABITS, habits: { ...HABITS.habits!, last_days, items: HABITS.habits!.items.map((item) => ({ ...item, days: [] })) } }]), 'Gewohnheiten');
    expect(old.match(/<i /g)).toHaveLength(7);
  });

  it('gives every app its tile, kochma two, each opening its details', () => {
    at(12);
    const html = page([KITCHEN, HABITS, CHORES, CAR]);
    expect(html.match(/class="cover"/g)).toHaveLength(5);
    expect(html).toContain('aria-label="Einkauf: Einzelheiten zeigen"');
    expect(text(tile(html, 'Gewohnheiten'))).toContain('1 von 3');
    expect(text(tile(html, 'Aufgaben'))).toContain('3 offen eine davon überfällig');
    expect(text(tile(html, 'Essen'))).toContain('Gulasch Abend Läuft ab: Joghurt morgen');
    expect(text(tile(html, 'Einkauf'))).toContain('7 Dinge Milch Brot');
    expect(text(tile(html, 'Auto'))).toMatch(/Mit Alex unterwegs −23,50\s€ zahlst du noch/);
  });

  it('says who has the car: a trip that is open comes before the calendar', () => {
    at(12);
    const car = (change: Partial<NonNullable<TodaySource['car']>>) => text(tile(page([{ ...CAR, car: { ...CAR.car!, ...change } }]), 'Auto'));
    expect(car({})).toContain('Mit Alex unterwegs');
    expect(car({})).toContain('Alex, noch unterwegs du, 14:00–18:00');
    expect(car({ open_trips: [] })).toContain('Frei bis 14:00');
    expect(car({ open_trips: [], reservations: [], reservations_count: 0 })).toMatch(/Auto"?>? Frei /);
    // Nothing in the calendar, but a trip is open: not free
    expect(car({ reservations: [], reservations_count: 0 })).not.toContain('Frei');
    expect(car({ balance: { cents: 0, currency: 'EUR' } })).toContain('Dein Saldo ist ausgeglichen.');
    at(15);
    expect(car({ open_trips: [] })).toContain('Für dich bis 18:00');
  });

  it('shows tomorrow from the evening on: meals, what falls due, the car', () => {
    at(19);
    const kitchen: TodaySource = { ...KITCHEN, tomorrow: { meals: [{ slot: 'Abend', title: 'Krautfleckerl', kind: 'recipe', done: false, path: '/g/4/recipes/9', daytime: 'evening' }], chores: null, chores_count: 0 } };
    const chores: TodaySource = { ...CHORES, tomorrow: { meals: null, chores: [{ id: 50, due_on: '2026-12-17', title: 'Biomüll', list: 'Wohnung', overdue_days: 0, turn_name: 'Sam', path: '/g/2/tasks/50' }], chores_count: 3 } };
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
    expect(day).toMatch(/Nachmittag.*Zahnarzt.*15:00–15:30 · Hauptplatz 1 · Familie.*Ohne Uhrzeit.*Ferien.*ganztägig, bis Fr 18\.12\. · Familie/);
    // Tomorrow's event is not today's
    expect(day).not.toContain('Biomüll');
    expect(text(html)).toMatch(/Um 15:00:\s*Zahnarzt/);
    // Its events are the day's: no tile, and no page to open
    expect(html).not.toContain('aria-label="Termine"');
    expect(html).not.toContain('href=""');
    at(16);
    // What has begun is no longer the next thing
    expect(text(page([CALENDAR]))).not.toMatch(/Um 15:00/);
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

  it('sums up the day in a few words: what is open, the next event, the car', () => {
    at(9);
    const html = text(page([CHORES, CAR, HABITS, KITCHEN]));
    // In the order of the apps; meals and shopping have their tiles
    expect(html).toContain('Noch offen: 3 Aufgaben, eine davon überfällig und 2 Gewohnheiten.'.replace('Noch', 'Heute noch'));
    // Someone else's trip is open: the car is out, whatever is reserved
    expect(html).toContain('Golf ist mit Alex unterwegs. Das Auto ist heute ab 14:00 für dich reserviert.');
    at(15);
    expect(text(page([CAR]))).toContain('Das Auto ist bis 18:00 für dich reserviert.');
    at(19);
    expect(text(page([CAR]))).not.toContain('für dich reserviert');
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

  it('asks for a missing key in the profile', () => {
    const html = page([{ ...base, id: 3, kind: 'pomale', name: 'pomale', key_holder: 'person', status: 'unconfigured', reason: 'no_key' }]);
    expect(text(html)).toContain('Schlüssel fehlt');
    expect(html).toContain('href="/profile#keys"');
    // Nothing to look into, but the app itself can be opened
    expect(html).not.toContain('class="cover"');
    expect(tile(html, 'Gewohnheiten')).toContain('href="https://apps.example.org/?from=home"');
  });

  it('keeps the other apps when one does not answer', () => {
    const html = text(page([{ ...KITCHEN, status: 'error', reason: 'timeout', kitchen: null }, HABITS]));
    expect(html).toContain('Essen und Einkauf');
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

describe('the sheets behind the tiles', () => {
  afterEach(() => vi.useRealTimers());
  const sheet = (source: TodaySource, topic: Parameters<typeof DetailSheet>[0]['topic']) => render(<DetailSheet source={source} topic={topic} day="2026-12-16" onClose={() => undefined} />, []);

  it('habits: to tick off, amounts also back by one or done at once', () => {
    const html = sheet(HABITS, 'habits');
    expect(text(html)).toContain('Gewohnheiten 1 von 3 erledigt');
    expect(html).toContain('aria-label="Lesen: eins weniger"');
    expect(html).toContain('aria-label="Lesen: ganz erledigt"');
    expect(html).not.toContain('Gehen: eins weniger');
    expect(text(html)).toContain('pomale öffnen');
  });

  it('chores: what is due and whose turn it is, ticked off in machma', () => {
    const words = text(sheet(CHORES, 'chores'));
    expect(words).toContain('Heute ist eine Aufgabe erledigt · Diese Woche 9 von 14 erledigt');
    expect(words).toContain('Müll raus Wohnung heute');
    expect(words).toContain('und eine weitere in machma');
  });

  it('chores: ticked off here with a machma that names whom it counts for', () => {
    const people = [{ id: 1, name: 'Emma' }, { id: 2, name: 'Sam' }];
    const html = sheet({ ...CHORES, chores: { ...CHORES.chores!, people } }, 'chores');
    // Emma's turn: a tap is enough; open to anyone: the tap first asks who did it
    expect(html).toContain('class="row" aria-pressed="false" data-tick="c5-41"');
    expect(html).toContain('class="row" aria-expanded="false" data-tick="c5-42"');
    expect(html).toContain('aria-label="Bad putzen: machma öffnen"');
    expect(sheet(CHORES, 'chores')).not.toContain('data-tick');
  });

  it('training: what is to come, the week, the goal and the recovery', () => {
    const html = sheet(TRAINING, 'training');
    expect(text(html)).toContain('Laufen, locker 2:10 h von 5:30 h diese Woche · Erholung: heute lieber locker · Noch 62 Tage bis Halbmarathon');
    expect(text(html)).toContain('Rad Erledigt · 1:15 h · 31,2 km');
    expect(html).toContain('href="https://apps.example.org/activities/512?from=home"');
    expect(html.match(/<i /g)).toHaveLength(28);
  });

  it('shopping: tick off, add, and the whole list in kochma', () => {
    const html = render(<ShoppingSheet source={KITCHEN} kitchen={{ ...KITCHEN.kitchen!, shopping: [{ id: 71, text: 'Milch', checked: true }, { id: 72, text: 'Brot' }], shopping_count: 6 }} write onClose={() => undefined} />, []);
    expect(html).toContain('aria-label="Auf die Einkaufsliste setzen"');
    expect(html).toContain('class="row done" aria-pressed="true" data-tick="s1-71"');
    expect(text(html)).toContain('6 Dinge');
    expect(text(html)).toContain('und 5 weitere in kochma');
    expect(html).toContain('href="https://kochma.example.org/g/4/shopping?via=provider&amp;from=home"');
  });

  it('car: every reservation and trip, a time on another day with its day', () => {
    at(9);
    const words = text(sheet(CAR, 'car'));
    expect(words).toContain('Fahrt ohne End-km Golf · Alex · ab 48.210 km seit Di 15.12.');
    expect(words).toContain('14:00–18:00 Golf du');
    expect(words).toContain('morgen 07:30 – Fr 18.12. 09:00 Golf · Alex');
    expect(words).toMatch(/−23,50\s€ zahlst du noch/);
  });
});
