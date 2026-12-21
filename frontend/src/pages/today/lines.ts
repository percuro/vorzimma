import { sessionTitle } from '../../lib/dayItems';
import type { CarToday, KitchenToday, TrainingToday } from '../../lib/types';
import type { Format } from '../../lib/format';
import type { Messages } from '../../i18n';
import { carNow } from '../../lib/car';
import { clockNow, daysBetween } from '../../lib/dates';

/** Sentences that a tile and its sheet share. */

export const expiringLine = (kitchen: KitchenToday, day: string, t: Messages, f: Format) =>
  kitchen.expiring_count > 0 ? t.today.expiring(kitchen.expiring.map((item) => `${item.name} ${t.today.relativeDay(daysBetween(day, item.best_before), f.short(item.best_before))}`)) : null;

/** Who has the car now, in a few words: a trip without end km before what is reserved (lib/car). */
export function carLine(car: CarToday, day: string, t: Messages, f: Format): string {
  const { out, running, later } = carNow(car, `${day}T${clockNow()}`);
  const until = (moment: string) => (moment.slice(0, 10) === day ? f.clock(moment) : `${f.short(moment)} ${f.clock(moment)}`);
  if (out.length > 0) return out[0].mine ? t.today.car.mine : t.today.car.with(out[0].name);
  if (running.length > 0) return running[0].mine ? t.today.car.yours(until(running[0].ends_at)) : t.today.car.taken(running[0].name, until(running[0].ends_at));
  return later.length > 0 ? t.today.car.freeUntil(f.clock(later[0].starts_at)) : t.today.car.free;
}

/** What stands first: what is still planned today, else what was done, else that there is nothing. */
export const trainingLine = (training: TrainingToday, t: Messages) =>
  training.sessions.length > 0 ? sessionTitle(training.sessions[0], t) : t.training.nothing;

export const weekLine = (training: TrainingToday, t: Messages) => {
  const done = t.training.time(training.minutes_done);
  return training.minutes_planned !== null ? `${done} ${t.training.weekOf(t.training.time(training.minutes_planned))}` : training.minutes_done > 0 ? `${done} ${t.training.thisWeek}` : '';
};
