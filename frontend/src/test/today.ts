import type { TodaySource } from '../lib/types';

/** What the four apps answer on 16 December 2026, for the tests of Today, Tasks and Apps. */
export const base = { public_url: 'https://apps.example.org', open_url: 'https://apps.example.org', habits: null, kitchen: null, chores: null, car: null, calendar: null, tomorrow: null, reason: null } as const;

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
    shopping: ['Milch', 'Brot'],
    shopping_count: 7,
    shopping_path: '/g/4/shopping',
    expiring: [{ name: 'Joghurt', best_before: '2026-12-17', leftovers: false }],
    expiring_count: 1,
  },
};

export const HABITS: TodaySource = {
  ...base,
  id: 2,
  kind: 'pomale',
  name: 'pomale',
  key_holder: 'person',
  status: 'ok',
  // As a pomale before 1.3.0 answers: without the days before today
  habits: { due: 3, done: 1, open: [{ name: 'Lesen', progress: '10 / 20 Seiten' }, { name: 'Gehen', progress: null }], open_count: 2, message: '', last_days: [] },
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
      { title: 'Bad putzen', list: 'Wohnung', overdue_days: 2, turn_name: 'Emma', path: '/g/2/tasks/41' },
      { title: 'Müll raus', list: 'Wohnung', overdue_days: 0, turn_name: null, path: '/g/2/tasks/42' },
    ],
    due_count: 3,
    overdue_count: 1,
    done: 1,
    week: { done: 9, total: 14 },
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
