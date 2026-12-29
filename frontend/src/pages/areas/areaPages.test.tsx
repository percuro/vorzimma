import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, SAM, text } from '../../test/render';
import type { CarArea, KitchenWeek, PlanEntry, SharedArea } from '../../lib/areaTypes';
import type { TodaySource } from '../../lib/types';
import { CAR, HABITS, KITCHEN, MONEY, SHARED, TRAINING } from '../../test/today';
import { CarPage } from './CarPage';
import { FoodPage } from './FoodPage';
import { MoneyPage } from './MoneyPage';
import { TrainingPage } from './TrainingPage';

const show = (page: ReactElement, path: string, sources: TodaySource[], more: [readonly unknown[], unknown][] = []) =>
  render(page, [[['today'], { date: '2026-12-16', tomorrow: null, sources }], ...more], SAM, path);
const connected = (source: TodaySource, ...scopes: string[]): TodaySource => ({ ...source, scopes: ['read', ...scopes] });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 16, 15, 0));
});
afterEach(() => vi.useRealTimers());

const meal = (change: Partial<PlanEntry>): PlanEntry => ({ id: 1, day: '2026-12-16', slot_id: 2, kind: 'recipe', title: 'Gulasch', recipe: { id: 7 }, servings: 4, done: false, version: 1, path: '/g/4/recipes/7', ...change });
const WEEK: KitchenWeek = {
  start: '2026-12-14',
  today: '2026-12-16',
  slots: [{ id: 1, name: 'Mittag' }, { id: 2, name: 'Abend' }],
  entries: [meal({}), meal({ id: 2, day: '2026-12-14', slot_id: 1, title: 'Linsensuppe', done: true })],
};

describe('FoodPage', () => {
  const week: [readonly unknown[], unknown] = [['area', 1, 'meals?week=2026-12-14'], WEEK];

  it('shows the week; a meal opens to be changed, an eaten one its recipe', () => {
    const html = show(<FoodPage />, '/areas/food', [connected(KITCHEN, 'shopping', 'kitchen')], [week]);
    expect(text(html)).toContain('Gulasch Abend · 4 Portionen');
    expect(html).toMatch(/<button type="button" class="entry">.*?Gulasch/);
    expect(html).toMatch(/<a class="entry done" href="https:\/\/kochma\.example\.org\/g\/4\/recipes\/7[^"]*">.*?Linsensuppe/);
    expect(html).toContain('aria-label="Mahlzeit planen, Mittwoch, 16. Dezember"');
    expect(html).not.toContain('connect-hint');
  });

  it('only shows it with a key that reads, and offers to connect', () => {
    const html = show(<FoodPage />, '/areas/food', [KITCHEN], [week]);
    expect(html).not.toContain('<button type="button" class="entry">');
    expect(text(html)).toContain('Verbinde kochma');
    expect(html).toContain('connect-hint');
  });

  it('keeps what is bought behind the open list', () => {
    const line = { amount: null, unit: null, note: null, version: 1 };
    const product = (name: string) => ({ name, singular: null, plural: null });
    const items = [{ ...line, id: 71, product: product('Milch'), checked: false }, { ...line, id: 72, product: product('Brot'), checked: true }];
    const html = show(<FoodPage />, '/areas/food?show=shopping', [connected(KITCHEN, 'shopping', 'kitchen')], [[['area', 1, 'shopping'], { items }]]);
    expect(html.indexOf('Milch')).toBeLessThan(html.indexOf('<details class="behind">'));
    expect(html.indexOf('Brot')).toBeGreaterThan(html.indexOf('<details class="behind">'));
  });
});

const AREA: CarArea = {
  today: '2026-12-16',
  cars: [
    { id: 11, name: 'Golf', last_km: 48210, open_trip: { id: 9, date: '2026-12-15', start_km: 48210, name: 'Alex', mine: false } },
    { id: 12, name: 'Polo', last_km: 9100, open_trip: null },
  ],
  people: [{ id: 1, name: 'Alex', me: false }, { id: 2, name: 'Sam', me: true }],
  reservations: [
    { id: 31, car_id: 12, user_id: 2, starts_at: '2026-12-16T14:00:00', ends_at: '2026-12-16T18:00:00', note: 'Zahnarzt', created_by: 2 },
    { id: 32, car_id: 11, user_id: 1, starts_at: '2026-12-17T07:30:00', ends_at: '2026-12-18T09:00:00', note: null, created_by: 1 },
  ],
};

describe('CarPage', () => {
  it('says how each car stands and offers what comes next', () => {
    const html = show(<CarPage />, '/areas/car', [connected(CAR, 'drive')], [[['area', 6, 'car'], AREA]]);
    const words = text(html);
    expect(words).toContain('Golf Unterwegs · Alex · seit Di 15.12. · ab 48.210 km Fahrt beenden');
    expect(words).toContain('Polo Für dich reserviert bis 18:00 · 9.100 km Losfahren');
    expect(html).toContain('aria-label="Losfahren mit Polo"');
  });

  it('opens a reservation only to whom it belongs', () => {
    const html = show(<CarPage />, '/areas/car', [connected(CAR, 'drive')], [[['area', 6, 'car'], AREA]]);
    expect(html).toMatch(/<button type="button" class="row">(?:(?!<\/button>).)*14:00–18:00(?:(?!<\/button>).)*Zahnarzt/);
    expect(html).toMatch(/<li class="row">(?:(?!<\/li>).)*morgen 07:30 – Fr 18\.12\. 09:00/);
  });

  it('shows the day and offers to connect with a key that only reads', () => {
    const html = show(<CarPage />, '/areas/car', [CAR]);
    expect(text(html)).toContain('Verbinde fahrma');
    expect(html).toContain('href="https://apps.example.org/g/3/reservation/31');
    expect(html).not.toContain('Fahrt beenden');
  });
});

const SHARED_AREA: SharedArea = {
  groups: [{ id: 5, name: 'Wohnung', currency: 'EUR', today: '2026-12-16', people: [{ user_id: 1, display_name: 'Alex', me: false, balance_cents: -1250 }, { user_id: 2, display_name: 'Sam', me: true, balance_cents: 1250 }], usual_split: false }],
  people: [{ user_id: 1, display_name: 'Alex', currency: 'EUR', cents: 1250 }],
};

describe('MoneyPage', () => {
  it('says with whom something is open, and each group behind it', () => {
    const html = show(<MoneyPage />, '/areas/money', [MONEY, connected(SHARED, 'groups')], [[['area', SHARED.id, 'shared'], SHARED_AREA]]);
    const words = text(html).replace(/\u00a0/g, ' ');
    expect(words).toContain('Finanzen');
    expect(words).toContain('Alex schuldet dir 12,50 €');
    expect(words).toContain('Wohnung Alex schuldet · 12,50 € Du bekommst 12,50 €');
    expect(words).toContain('Ausgabe eintragen');
  });

  it('offers no expense with a key that only reads', () => {
    const words = text(show(<MoneyPage />, '/areas/money', [SHARED]));
    expect(words).toContain('Verbinde teilma');
    expect(words).not.toContain('Ausgabe eintragen');
  });

  it('says so when the household has neither app', () => {
    expect(text(show(<MoneyPage />, '/areas/money', [HABITS]))).toContain('keine App');
  });
});

describe('TrainingPage', () => {
  it('shows the day and leads to the galaxy', () => {
    const html = show(<TrainingPage />, '/areas/training', [TRAINING]);
    expect(html).toContain('href="/galaxy"');
    expect(html).toContain('rennma öffnen');
  });

  it('says the balance of rennma, its suggestion and the challenge', () => {
    const challenge = { text: '2 Liter trinken', done: null };
    const balance = { asks_feeling: false, advice: null, session: 'easier', challenge } as const;
    const words = (change: Partial<NonNullable<TodaySource['training']>>) => text(show(<TrainingPage />, '/areas/training', [{ ...TRAINING, training: { ...TRAINING.training!, ...change } }]));
    // One word about today is enough: the balance has weighed the recovery already
    expect(words({ balance })).toContain('2:10 h von 5:30 h diese Woche · heute besser leichter · Noch 62 Tage bis Halbmarathon');
    expect(words({ balance })).toContain('2 Liter trinken Challenge des Tages');
    const open = words({ readiness: null, balance: { ...balance, asks_feeling: true, session: null, challenge: null } });
    expect(open).toContain('diese Woche · Morgenbilanz offen · Noch');
    expect(open).toContain('Morgenbilanz Wie fühlst du dich heute?');
  });
});
