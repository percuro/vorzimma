import { afterEach, describe, expect, it, vi } from 'vitest';
import { TodayPage } from './TodayPage';
import { ALEX, render, SAM, text } from '../test/render';
import type { Today, TodaySource } from '../lib/types';
import { base, CALENDAR, CAR, CHORES, HABITS, KITCHEN } from '../test/today';

const page = (sources: TodaySource[], me = SAM, tomorrow: string | null = null) =>
  render(<TodayPage />, [[['today'], { date: '2026-12-16', tomorrow, sources } satisfies Today]], me);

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
    const day = text(html.slice(html.indexOf('id="day-title"'), html.indexOf('aria-label="Essen und Einkauf"')));
    // Nothing is on in the morning: the part is left out. Lunch stands before the reservation at two
    expect(day).toMatch(/^[^A-Z]*Der Tag Nachmittag Jetzt Linsensuppe Mittag · gegessen kochma öffnen 14:00–18:00 Golf du fahrma öffnen Abend Gulasch Abend \(kochma\) Ohne Uhrzeit Fahrt ohne End-km/);
    expect(day).toContain('Bad putzen Wohnung · dran: Emma überfällig, seit 2 Tagen machma öffnen');
    expect(day).toContain('Lesen 10 / 20 Seiten (pomale) Gehen (pomale)');
    // Tomorrow's reservation is not today's
    expect(day).not.toContain('07:30');
    // What machma cut off
    expect(day).toContain('und eine weitere in machma');
    expect(html).toContain('<li class="now"><h3>Nachmittag');
  });

  it('marks the part of this hour only', () => {
    at(20);
    const html = page([KITCHEN]);
    expect(html).toContain('<li class="now"><h3>Abend');
    expect(html).not.toContain('<li class="now"><h3>Nachmittag');
  });

  it('gives a meal no time of day that kochma did not name', () => {
    // kochma before 1.4.0
    const old: TodaySource = { ...KITCHEN, kitchen: { ...KITCHEN.kitchen!, meals: KITCHEN.kitchen!.meals.map((meal) => ({ ...meal, daytime: null })) } };
    const words = text(page([old]));
    expect(words).toContain('Der Tag Ohne Uhrzeit Linsensuppe');
    expect(words).not.toContain('Nachmittag');
  });

  it('leaves the day out when nothing is on', () => {
    const quiet: TodaySource = { ...HABITS, habits: { due: 2, done: 2, open: [], open_count: 0, message: '', last_days: [] } };
    const html = page([quiet]);
    expect(html).not.toContain('day-title');
    expect(text(html)).toContain('Alles für heute erledigt.');
  });

  it('draws the week of the habits and of the chores', () => {
    const last_days = [4, 2, 3, 3, 1, 4, 1].map((done, index) => ({ date: `2026-12-${10 + index}`, due: index === 6 ? 3 : 4, done }));
    const html = page([{ ...HABITS, habits: { ...HABITS.habits!, last_days } }, CHORES]);
    expect(html.match(/<li( class="now")?><span class="value">/g)).toHaveLength(7);
    // Today's column stands out, the days before are quiet
    expect(html.match(/<i class="quiet"/g)).toHaveLength(6);
    expect(html).toContain('--unit:14px');
    const words = text(html);
    expect(words).toContain('Erledigte Gewohnheiten der letzten sieben Tage: Do 4 von 4, Fr 2 von 4, Sa 3 von 4, So 3 von 4, Mo 1 von 4, Di 4 von 4, Mi 1 von 3.');
    // machma: nine of fourteen as segments
    expect(words).toContain('Diese Woche 9 von 14 erledigt');
    expect(html.match(/<div class="segments" aria-hidden="true">(<i( class="on")?><\/i>){14}<\/div>/)).not.toBeNull();
  });

  it('shows tomorrow from the evening on: meals, what falls due, the car', () => {
    at(19);
    const kitchen: TodaySource = { ...KITCHEN, tomorrow: { meals: [{ slot: 'Abend', title: 'Krautfleckerl', kind: 'recipe', done: false, path: '/g/4/recipes/9', daytime: 'evening' }], chores: null, chores_count: 0 } };
    const chores: TodaySource = { ...CHORES, tomorrow: { meals: null, chores: [{ title: 'Biomüll', list: 'Wohnung', overdue_days: 0, turn_name: 'Sam', path: '/g/2/tasks/50' }], chores_count: 3 } };
    const html = page([kitchen, chores, CAR], SAM, '2026-12-17');
    const pane = text(html.slice(html.indexOf('id="tomorrow-title"'), html.indexOf('aria-label="Essen und Einkauf"')));
    expect(pane).toMatch(/Morgen: Donnerstag, 17\. Dezember Krautfleckerl Abend kochma öffnen Biomüll Wohnung · dran: Sam machma öffnen 07:30 – Fr 18\.12\. 09:00 Golf · Alex \(fahrma\) und 2 weitere /);
    expect(html).toContain('href="https://kochma.example.org/g/4/recipes/9?via=provider&amp;from=home"');
    // Before the evening, and while no app knows anything, there is no such pane
    expect(page([kitchen, chores, CAR])).not.toContain('tomorrow-title');
    expect(page([HABITS], SAM, '2026-12-17')).not.toContain('tomorrow-title');
  });

  it('puts events into the day: with a time in its part, the whole day without one', () => {
    at(9);
    const out = text(page([CALENDAR]));
    const day = out.slice(out.indexOf('Der Tag'), out.indexOf('Termine'));
    expect(day).toMatch(/Nachmittag.*Zahnarzt.*15:00–15:30 · Hauptplatz 1 · Familie.*Ohne Uhrzeit.*Ferien.*ganztägig, bis Fr 18\.12\. · Familie/);
    // Tomorrow's event is not today's
    expect(day).not.toContain('Biomüll');
    expect(out).toMatch(/Um 15:00:\s*Zahnarzt/);
  });

  it('shows today and tomorrow of every calendar in one pane', () => {
    at(16);
    const second: TodaySource = { ...CALENDAR, id: 8, name: 'Schule', calendar: { events: [{ title: null, location: null, starts_on: '2026-12-16', ends_on: '2026-12-17', starts_at: '2026-12-16T20:00:00', ends_at: '2026-12-17T07:00:00' }], events_count: 1 } };
    const html = page([CALENDAR, second]);
    expect(html.match(/id="calendar-title"/g)).toHaveLength(1);
    const pane = text(html.slice(html.indexOf('id="calendar-title"')));
    expect(pane).toMatch(/Heute.*Ferien.*Zahnarzt.*Termin.*20:00 – Do 17\.12\. 07:00 · Schule.*Morgen.*Biomüll.*Termin.*bis 07:00 · Schule/);
    // What has begun is no longer the next thing
    expect(text(html)).not.toMatch(/Um 15:00/);
    // A calendar has no page to open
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
    expect(text(page([{ ...CALENDAR, calendar: { events: [], events_count: 0 } }]))).toContain('Heute und morgen steht nichts im Kalender.');
  });

  it('sums up the day in one sentence', () => {
    const html = text(page([KITCHEN, HABITS]));
    expect(html).toContain('Sam');
    // In the order of the apps
    expect(html).toContain('Heute noch offen: 7 Dinge auf der Einkaufsliste und 2 Gewohnheiten.');
    expect(html).toContain('Als Nächstes gibt es Gulasch.');
  });

  it('shows what each app says, with a way into it', () => {
    const html = page([KITCHEN, HABITS]);
    // In a browser tab with the mark for the way back (not in the installed app, see lib/openApp)
    expect(html).toContain('href="https://kochma.example.org/?via=provider&amp;from=home"');
    expect(html).toContain('kochma öffnen');
    const words = text(html);
    expect(words).toContain('Essen und Einkauf');
    expect(words).toContain('Linsensuppe');
    expect(words).toContain('Milch, Brot und 5 weitere');
    expect(words).toContain('Läuft ab: Joghurt morgen');
    expect(words).toContain('Gewohnheiten: pomale öffnen 1 von 3 heute');
    // One segment per habit, the done ones filled; the number stands beside it as text
    expect(html.match(/<i class="on"><\/i>/g)).toHaveLength(1);
    expect(html.match(/<i( class="on")?><\/i>/g)).toHaveLength(3);
    expect(words).toContain('Lesen 10 / 20 Seiten');
  });

  it('names chores, the overdue ones and the car in the sentence', () => {
    at(9);
    const html = text(page([CHORES, CAR, HABITS]));
    expect(html).toContain('Heute noch offen: 3 Aufgaben, eine davon überfällig und 2 Gewohnheiten.');
    // Someone else's trip is open: the car is out, whatever is reserved
    expect(html).toContain('Golf ist mit Alex unterwegs. Das Auto ist heute ab 14:00 für dich reserviert.');
    at(15);
    expect(text(page([CAR]))).toContain('Das Auto ist bis 18:00 für dich reserviert.');
    at(19);
    expect(text(page([CAR]))).not.toContain('für dich reserviert');
  });

  it('shows what is due and whose turn it is', () => {
    const words = text(page([CHORES]));
    expect(words).toContain('3 offen heute, eine davon überfällig');
    expect(words).toContain('Bad putzen Wohnung · dran: Emma überfällig, seit 2 Tagen');
    expect(words).toContain('Müll raus Wohnung heute');
    expect(words).toContain('und eine weitere in machma');
    expect(words).toContain('Heute ist eine Aufgabe erledigt.');
  });

  it('shows the car today and tomorrow and only the own balance', () => {
    const words = text(page([CAR]));
    expect(words).toContain('Fahrt ohne End-km Golf · Alex · ab 48.210 km seit Di 15.12.');
    expect(words).toContain('14:00–18:00 Golf du');
    expect(words).toContain('morgen 07:30 – Fr 18.12. 09:00 Golf · Alex');
    expect(words).toMatch(/−23,50\s€ zahlst du noch/);
  });

  it('opens the entry itself where the app has a page for it', () => {
    const html = page([CAR, CHORES, KITCHEN]);
    // fahrma: the reservation and the running trip
    expect(html).toContain('href="https://apps.example.org/g/3/reservation/31?from=home"');
    expect(html).toContain('href="https://apps.example.org/g/3/trip/512?from=home"');
    // machma: the task; kochma: the recipe and the shopping list, logged in like the app itself
    expect(html).toContain('href="https://apps.example.org/g/2/tasks/41?from=home"');
    expect(html).toContain('href="https://kochma.example.org/g/4/recipes/7?via=provider&amp;from=home"');
    expect(html).toContain('href="https://kochma.example.org/g/4/shopping?via=provider&amp;from=home"');
    // The link says where it leads
    expect(text(html)).toContain('14:00–18:00 Golf du fahrma öffnen');
  });

  it('leaves a row as text when the app does not name the entry', () => {
    // Alex's reservation has no number (fahrma before 0.16), the note in kochma has no recipe
    const html = page([CAR, KITCHEN]);
    // In the day: the reservation, the trip, the meal with a recipe; in the panes: the trip, the reservation, the shopping list
    expect(html.match(/<a class="row/g)).toHaveLength(6);
    const words = text(html);
    expect(words).toContain('morgen 07:30 – Fr 18.12. 09:00 Golf · Alex');
    expect(words).not.toContain('Golf · Alex fahrma öffnen');
  });

  it('says when the car is free and the balance is even', () => {
    const free: TodaySource = { ...CAR, car: { reservations: [], reservations_count: 0, open_trips: [], balance: { cents: 0, currency: 'EUR' } } };
    const words = text(page([free]));
    expect(words).toContain('Heute und morgen ist das Auto frei.');
    // Nothing in the calendar, but a trip is open: not free
    expect(text(page([{ ...free, car: { ...free.car!, open_trips: CAR.car!.open_trips } }]))).not.toContain('frei');
    expect(words).toContain('Dein Saldo ist ausgeglichen.');
    expect(text(page([{ ...CHORES, chores: { due: [], due_count: 0, overdue_count: 0, done: 0, week: null } }]))).toContain('Heute ist nichts fällig.');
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
