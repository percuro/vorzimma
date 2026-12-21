import type { CarToday } from './types';

/**
 * Who has the car now, and what is still reserved today: one rule for every page that says so.
 *
 * A trip without end km comes first: the car is out, whatever the calendar says. Then what is
 * reserved: running, or still to come today. Only when there is neither is the car free.
 */
export interface CarNow {
  /** Trips without end km, the person's own first */
  out: CarToday['open_trips'];
  /** Reservations running at this moment, also one that began on a day before */
  running: CarToday['reservations'];
  /** Reservations that begin later today */
  later: CarToday['reservations'];
  free: boolean;
}

/** `now`: the moment as the times of the entries are written, "2026-12-16T14:05" */
export function carNow(car: CarToday, now: string): CarNow {
  const day = now.slice(0, 10);
  const minute = (moment: string) => moment.slice(0, 16);
  const out = [...car.open_trips].sort((a, b) => Number(b.mine) - Number(a.mine));
  const running = car.reservations.filter((r) => minute(r.starts_at) <= now && now < minute(r.ends_at));
  const later = car.reservations.filter((r) => r.starts_at.slice(0, 10) === day && minute(r.starts_at) > now);
  return { out, running, later, free: !out.length && !running.length && !later.length };
}
