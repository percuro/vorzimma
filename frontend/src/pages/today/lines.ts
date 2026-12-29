import { joined, sessionTitle } from '../../lib/dayItems';
import type { CarToday, KitchenToday, MoneyFree, MoneyToday, TodaySource, TrainingToday } from '../../lib/types';
import type { Format } from '../../lib/format';
import type { Messages } from '../../i18n';
import { carNow } from '../../lib/car';
import { clockNow, daysBetween } from '../../lib/dates';
import type { Topic } from '../../lib/topics';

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

/** "Frei · morgen 09:00 Sam", while nothing is on today and nobody is out. */
function carFree(car: CarToday, day: string, t: Messages, f: Format): string | undefined {
  if (!carNow(car, `${day}T${clockNow()}`).free) return undefined;
  const next = car.reservations.find((reservation) => reservation.starts_at.slice(0, 10) > day);
  if (!next) return t.today.car.free;
  const on = next.starts_at.slice(0, 10);
  return joined([t.today.car.free, `${t.today.relativeDay(daysBetween(day, on), f.short(on))} ${f.clock(next.starts_at)} ${next.mine ? t.today.you : next.name}`]);
}

/** What an app says in one line while there is nothing to look at: then it needs no tile. */
export function quietWords({ kitchen, shared, car, training, money }: TodaySource, day: string, t: Messages, f: Format): Partial<Record<Topic, string>> {
  const still = training && training.sessions.length === 0 && !training.balance?.asks_feeling && !training.balance?.advice && !training.balance?.challenge;
  return {
    shopping: kitchen && kitchen.shopping_count === 0 && kitchen.expiring_count === 0 ? t.today.listEmpty : undefined,
    shared: shared?.open.length === 0 ? t.shared.even : undefined,
    car: car ? carFree(car, day, t, f) : undefined,
    training: still ? weekLine(training, t) || t.training.nothing : undefined,
    money: money && !money.free && money.due.length === 0 ? t.money.noStanding : undefined,
  };
}

/** What stands first: what is still planned today, else what was done, else what rennma suggests for a
 * day without a plan (or that it first asks how one feels), else that there is nothing. */
export function trainingLine({ sessions, balance }: TrainingToday, t: Messages): string {
  if (sessions.length > 0) return sessionTitle(sessions[0], t);
  if (balance?.asks_feeling) return t.training.balanceOpen;
  return balance?.advice ? t.training.advice[balance.advice.level] : t.training.nothing;
}

/** "Laufen · 40 bis 60 min", for a day without a plan on which nothing was trained yet. */
export function adviceLine({ sessions, balance }: TrainingToday, t: Messages): string {
  if (sessions.length > 0 || !balance?.advice) return '';
  const { sport, minutes_from: from, minutes_to: to } = balance.advice;
  return joined([sport && t.training.sports[sport], from !== null && to !== null && to > 0 && t.training.minutes(from, to)]);
}

/** What the balance says about the session that is still to come; nothing if it stays as planned. */
export function balanceWord({ sessions, balance }: TrainingToday, t: Messages): string | null {
  if (!balance || !sessions.some((session) => !session.done)) return null;
  return balance.asks_feeling ? t.training.balanceOpen : balance.session && t.training.better[balance.session];
}

/** "2 Liter trinken · Geschafft" */
export const challengeLine = ({ balance }: TrainingToday, t: Messages) =>
  balance?.challenge ? joined([balance.challenge.text, balance.challenge.done && t.training.challengeDone]) : null;

export const weekLine = (training: TrainingToday, t: Messages) => {
  const done = t.training.time(training.minutes_done);
  return training.minutes_planned !== null ? `${done} ${t.training.weekOf(t.training.time(training.minutes_planned))}` : training.minutes_done > 0 ? `${done} ${t.training.thisWeek}` : '';
};

/** "1.240 € frei bis zum Gehalt", or how much is missing; without a balance that there is none. */
export const freeLine = ({ free }: MoneyToday, t: Messages, f: Format) =>
  free ? `${f.euros(free.cents)} ${freeWords(free, t)}` : t.money.noStanding;

export const freeWords = (free: MoneyFree, t: Messages) => (free.cents < 0 ? t.money.missing : t.money.free)(free.until_payday);

/** Leistma knows the bookings up to a day some time ago: the amount then says of when it is. */
const STALE = 3;

export const freeDetails = (free: MoneyFree, day: string, t: Messages, f: Format) =>
  joined([
    free.per_day_cents > 0 && daysBetween(day, free.until) > 1 && t.money.perDay(f.euros(free.per_day_cents)),
    daysBetween(free.known_on, day) > STALE && t.money.knownOn(f.short(free.known_on)),
  ]);

/** What goes off next: "Strom morgen". */
export const nextDue = ({ due: [next] }: MoneyToday, day: string, t: Messages, f: Format) =>
  next ? `${next.name} ${t.today.relativeDay(daysBetween(day, next.day), f.short(next.day))}` : null;
