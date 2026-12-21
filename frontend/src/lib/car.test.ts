import { describe, expect, it } from 'vitest';
import { carNow } from './car';
import type { CarToday } from './types';

const reservation = (starts_at: string, ends_at: string, mine = false, car = 'Golf') => ({ car, starts_at, ends_at, name: mine ? 'Sam' : 'Alex', mine, path: null });
const trip = (mine: boolean, car = 'Golf') => ({ car, date: '2026-12-15', start_km: 48210, name: mine ? 'Sam' : 'Alex', mine, path: null });
const car = (open_trips: CarToday['open_trips'], reservations: CarToday['reservations'] = []): CarToday =>
  ({ open_trips, reservations, reservations_count: reservations.length, balance: null });
const NOW = '2026-12-16T12:00';

describe('carNow', () => {
  it('is free only without a trip and without a reservation', () => {
    expect(carNow(car([]), NOW).free).toBe(true);
  });

  it('is not free while anyone’s trip is open, with an empty calendar', () => {
    expect(carNow(car([trip(false)]), NOW).free).toBe(false);
    expect(carNow(car([trip(true)]), NOW).free).toBe(false);
  });

  it('puts the person’s own trip first', () => {
    expect(carNow(car([trip(false, 'Polo'), trip(true)]), NOW).out.map((t) => t.car)).toEqual(['Golf', 'Polo']);
  });

  it('counts a reservation that began on a day before and is still on', () => {
    const now = carNow(car([], [reservation('2026-12-14T08:00:00', '2026-12-17T20:00:00')]), NOW);
    expect(now.running).toHaveLength(1);
    expect(now.free).toBe(false);
  });

  it('is free again once a reservation is over, and does not count tomorrow’s', () => {
    const over = reservation('2026-12-16T08:00:00', '2026-12-16T12:00:00');
    const tomorrow = reservation('2026-12-17T07:30:00', '2026-12-17T09:00:00');
    expect(carNow(car([], [over, tomorrow]), NOW)).toEqual({ out: [], running: [], later: [], free: true });
  });

  it('knows what is still to come today', () => {
    const now = carNow(car([], [reservation('2026-12-16T14:00:00', '2026-12-16T18:00:00', true)]), NOW);
    expect(now.later).toHaveLength(1);
    expect(now.free).toBe(false);
  });
});
