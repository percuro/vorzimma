import { describe, expect, it } from 'vitest';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { appPlaces, ownPlaces } from '../i18n/places';
import { CALENDAR, CAR, CHORES, KITCHEN, MONEY, SHARED } from '../test/today';
import { almost, everything, ranked } from './finding';
import { createFormat } from './format';
import type { Days, Today, TodaySource } from './types';

const day = (sources: TodaySource[]): Today => ({ date: '2026-12-16', timezone: 'Europe/Vienna', sources }) as unknown as Today;
const IN_GROUP = { ...CAR, open_url: 'https://fahrma.example.org/g/3?via=provider' };
const all = (sources: TodaySource[] = [KITCHEN, CHORES, IN_GROUP, MONEY, SHARED, CALENDAR], role: 'admin' | 'user' = 'user', ahead?: Days) =>
  everything({ day: day(sources), ahead, me: { role }, lang: 'de', t: de, f: createFormat('de'), here: 'hier eintragen' });
const titles = (typed: string, ...rest: Parameters<typeof all>) => ranked(all(...rest), typed).map((found) => found.title);

describe('The search', () => {
  it('finds nothing while nothing is typed', () => {
    expect(titles('  ')).toEqual([]);
  });

  it('leads to the right place in an app, in the group it opens with', () => {
    const [first] = ranked(all(), 'Kilometerstand');
    expect(first.title).toBe('Fahrt eintragen');
    expect(first.href).toBe('https://fahrma.example.org/g/3/trip/new?via=provider&from=home');
    const [sheet] = ranked(all(), 'csv');
    expect(sheet.href).toContain('/bookings?');
    expect(sheet.href).toContain('open=file');
  });

  it('opens the first page of an app whose group is not known', () => {
    const [first] = ranked(all([CAR]), 'Tanken');
    expect(first.href).toBe('https://apps.example.org/?from=home');
  });

  it('opens the form of the overview where it has one, and the page of the app where not', () => {
    const connected = { ...IN_GROUP, scopes: ['read', 'drive'] };
    expect(ranked(all([connected]), 'Auto reservieren')[0]).toMatchObject({ meta: `${CAR.name} · hier eintragen`, add: { what: 'reservation' } });
    expect(ranked(all([IN_GROUP]), 'Auto reservieren')[0]).toMatchObject({ meta: CAR.name, href: expect.stringContaining('/g/3/reservation/new') as string });
  });

  it('puts a word of the name before another word for the same thing', () => {
    expect(titles('auto')[0]).toBe('Auto');
    expect(titles('neue aufgabe')[0]).toBe('Neue Aufgabe');
    expect(titles('aufgabe neu')[0]).toBe('Neue Aufgabe');
  });

  it('forgives a slip of the finger only where nothing else fits', () => {
    expect(titles('Kilomterstand')).toEqual(['Fahrt eintragen']);
    expect(titles('vorart')).toContain('Vorrat');
    expect(titles('xyzzyx')).toEqual([]);
    expect(almost('kolometer', 'kilometerstand')).toBe(true);
    expect(almost('kolometre', 'kilometerstand')).toBe(false);
  });

  it('shows the administration only to it, and no page without its app', () => {
    expect(titles('einladen', [CHORES])).not.toContain('Person einladen');
    expect(titles('einladen', [CHORES], 'admin')).toContain('Person einladen');
    expect(titles('geld', [CHORES])).toEqual([]);
  });

  it('finds what is on, today and later, and of what repeats only the next time', () => {
    const task = { title: 'Müll rausbringen', list: 'Haushalt', name: null, done: false, overdue_days: 0, expected: true, path: '/g/1/tasks/4' };
    const later = { ...CHORES, meals: [], reservations: [], trips: null, events: [], sessions: [], tasks: [{ ...task, day: '2026-12-18' }, { ...task, day: '2026-12-25' }] };
    const ahead = { date: '2026-12-16', start: '2026-12-17', end: '2027-02-14', sources: [later] } as unknown as Days;
    const hits = ranked(all([CHORES], 'user', ahead), 'rausbringen');
    expect(hits.map((hit) => hit.meta)).toEqual([`Fr 18.12. · Haushalt · ${CHORES.name}`]);
    expect(hits[0].href).toContain('/g/1/tasks/4');
    const [event] = ranked(all([CALENDAR]), CALENDAR.calendar!.events[0].title!);
    expect(event.to).toBe('/calendar?view=month&day=2026-12-16');
  });

  it('knows every place in both languages, with addresses that lead somewhere', () => {
    for (const place of [...ownPlaces, ...Object.values(appPlaces).flat()]) {
      expect(place.at ?? '/').toMatch(/^\/[a-z/{}-]*(\?(open|view)=[a-z]+)?$/);
      for (const [name, also] of [place.de, place.en]) expect(name && also).toBeTruthy();
    }
    expect(ranked(everything({ day: day([IN_GROUP]), ahead: undefined, me: { role: 'user' }, lang: 'en', t: en, f: createFormat('en'), here: 'here' }), 'mileage')[0].title).toBe('Enter a trip');
  });
});
