import type { HabitItem, TodaySource } from '../lib/types';

/** What the apps answer on 16 December 2026, for the tests of Today, Tasks and Apps. */
export const base = { public_url: 'https://apps.example.org', open_url: 'https://apps.example.org', habits: null, kitchen: null, chores: null, car: null, training: null, money: null, shared: null, calendar: null, tomorrow: null, reason: null, scopes: null } as const;

export const KITCHEN: TodaySource = {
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
      { slot: 'Mittag', title: 'Linsensuppe', kind: 'recipe', done: true, path: '/g/4/recipes/7', daytime: 'midday' },
      // A note has no recipe to open
      { slot: 'Abend', title: 'Gulasch', kind: 'note', done: false, path: null, daytime: 'evening' },
    ],
    shopping: [{ id: 71, text: 'Milch' }, { id: 72, text: 'Brot' }],
    shopping_count: 7,
    shopping_path: '/g/4/shopping',
    expiring: [{ name: 'Joghurt', best_before: '2026-12-17', leftovers: false }],
    expiring_count: 1,
  },
};

const READING: HabitItem = { id: 21, name: 'Lesen', progress: '10 / 20 Seiten', done: false, value: 10, target: 20, unit: 'Seiten', at_most: false, days: [1, 1, 0.5, 0, 1, 1, 0.5] };
const WALKING: HabitItem = { id: 22, name: 'Gehen', progress: null, done: false, value: null, target: null, unit: null, at_most: false, days: [1, 0, null, 1, 1, 0, 0] };
const TEETH: HabitItem = { id: 23, name: 'Zahnseide', progress: null, done: true, value: null, target: null, unit: null, at_most: false, days: [1, 1, 1, 1, 1, 1, 1] };

/** The same day without a habit left, and without anything that was ticked off by name. */
export const NO_HABITS = { date: '2026-12-16', due: 2, done: 2, items: [], limits: [], open: [], open_count: 0, message: '', last_days: [] };

export const HABITS: TodaySource = {
  ...base,
  id: 2,
  kind: 'pomale',
  name: 'pomale',
  key_holder: 'person',
  status: 'ok',
  // As a pomale before 1.3.0 answers: without the days before today
  habits: { date: '2026-12-16', due: 3, done: 1, items: [READING, WALKING, TEETH], limits: [], open: [READING, WALKING], open_count: 2, message: '', last_days: [] },
};

export const CHORES: TodaySource = {
  ...base,
  id: 5,
  kind: 'machma',
  name: 'machma',
  key_holder: 'household',
  status: 'ok',
  chores: {
    due: [
      { id: 41, due_on: '2026-12-14', title: 'Bad putzen', list: 'Wohnung', overdue_days: 2, turn_name: 'Emma', mine: null, path: '/g/2/tasks/41' },
      { id: 42, due_on: '2026-12-16', title: 'Müll raus', list: 'Wohnung', overdue_days: 0, turn_name: null, mine: null, path: '/g/2/tasks/42' },
    ],
    due_count: 3,
    overdue_count: 1,
    done: 1,
    week: { done: 9, total: 14 },
    people: null,
  },
};

export const CAR: TodaySource = {
  ...base,
  id: 6,
  kind: 'fahrma',
  name: 'fahrma',
  key_holder: 'person',
  status: 'ok',
  car: {
    reservations: [
      { car: 'Golf', starts_at: '2026-12-16T14:00:00', ends_at: '2026-12-16T18:00:00', name: 'Sam', mine: true, path: '/g/3/reservation/31' },
      // As fahrma up to 0.15 sends it: without a number, so without a page
      { car: 'Golf', starts_at: '2026-12-17T07:30:00', ends_at: '2026-12-18T09:00:00', name: 'Alex', mine: false, path: null },
    ],
    reservations_count: 2,
    open_trips: [{ car: 'Golf', date: '2026-12-15', start_km: 48210, name: 'Alex', mine: false, path: '/g/3/trip/512' }],
    balance: { cents: -2350, currency: 'EUR' },
  },
};

export const TRAINING: TodaySource = {
  ...base,
  id: 8,
  kind: 'rennma',
  name: 'rennma',
  key_holder: 'person',
  status: 'ok',
  training: {
    sessions: [
      { sport: 'run', kind: 'easy', minutes: 45, meters: null, done: false, path: '/plan' },
      { sport: 'bike', kind: null, minutes: 75, meters: 31240, done: true, path: '/activities/512' },
    ],
    minutes_done: 130,
    minutes_planned: 330,
    last_days: Array.from({ length: 28 }, (_, index) => ({ date: new Date(Date.UTC(2026, 10, 19 + index)).toISOString().slice(0, 10), minutes: index % 3 ? 40 : 0 })),
    goal: { name: 'Halbmarathon', days_left: 62 },
    readiness: 'easy',
    balance: null,
  },
};

export const MONEY: TodaySource = {
  ...base,
  id: 9,
  kind: 'leistma',
  name: 'leistma',
  key_holder: 'person',
  status: 'ok',
  money: {
    free: { cents: 124_040, per_day_cents: 8_860, until: '2026-12-30', until_payday: true, known_on: '2026-12-15' },
    due: [
      { name: 'Strom', day: '2026-12-17', cents: 7_200, path: '/fixed?open=contract-3' },
      { name: 'Musikschule', day: '2026-12-21', cents: 6_450, path: '/fixed?open=contract-8' },
    ],
  },
};

export const SHARED: TodaySource = {
  ...base,
  id: 10,
  kind: 'teilma',
  name: 'teilma',
  key_holder: 'person',
  status: 'ok',
  shared: {
    open: [
      { cents: 12_550, currency: 'EUR', to_me: true },
      { cents: 400, currency: 'EUR', to_me: false },
      { cents: 3_000, currency: 'CHF', to_me: false },
    ],
  },
};

export const CALENDAR: TodaySource = {
  ...base,
  id: 7,
  kind: 'calendar',
  name: 'Familie',
  public_url: '',
  open_url: '',
  key_holder: 'household',
  status: 'ok',
  calendar: {
    events: [
      { title: 'Ferien', location: null, starts_on: '2026-12-14', ends_on: '2026-12-18', starts_at: null, ends_at: null },
      { title: 'Zahnarzt', location: 'Hauptplatz 1', starts_on: '2026-12-16', ends_on: '2026-12-16', starts_at: '2026-12-16T15:00:00', ends_at: '2026-12-16T15:30:00' },
      { title: 'Biomüll', location: null, starts_on: '2026-12-17', ends_on: '2026-12-17', starts_at: null, ends_at: null },
    ],
    events_count: 3,
  },
};
