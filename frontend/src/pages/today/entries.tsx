import type { ReactNode } from 'react';
import { TOPIC, type Topic } from '../../lib/topics';
import type { CalendarEvent, Chore, ChoresToday, Days, HabitItem, Meal, Today, TodaySource } from '../../lib/types';
import type { Messages } from '../../i18n';
import type { Format } from '../../lib/format';
import { addDays } from '../../lib/dates';
import { dayItems, eventTime, isOn, joined, MEAL_MINUTE, sessionMeta, sessionTitle } from '../../lib/dayItems';
import { habitMeta } from '../../lib/tick';

export type Part = 'morning' | 'afternoon' | 'evening' | 'untimed';
export const PARTS: Part[] = ['morning', 'afternoon', 'evening', 'untimed'];

/** Before noon, until five, after: the same three parts the greeting knows. */
export function partOf(hour: number): Exclude<Part, 'untimed'> {
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

export interface Clock {
  /** Minutes of the day; what goes on until another day ends at midnight */
  from: number;
  to: number;
  /** What stands large while it is the next thing of the day */
  title: string;
  place: string | null;
  /** False for what only others have to do with */
  yours: boolean;
}

export interface Entry {
  key: string;
  topic: Topic;
  /** The app it comes from, and where that opens; a calendar has no page */
  name: string;
  openUrl: string;
  part: Part;
  /** Minutes of the day, to order what has a time within its part */
  minute: number;
  title: string;
  meta: string;
  path: string | null;
  done?: boolean;
  /** The hours it really has on this day, not only a part of it: an event, the car */
  clock?: Clock;
  tail?: ReactNode;
  /** A habit that can be ticked off right here */
  habit?: { source: TodaySource; item: HabitItem };
  /** A chore, with what can be done with it here */
  chore?: { source: TodaySource; chores: ChoresToday; task: Chore };
  /** Only somebody else has to do with it: it waits folded below the person's own day */
  others?: boolean;
}

/** Somebody else's turn, as far as machma says so. Open to anyone is everybody's. */
const othersTurn = (task: Chore) => task.mine === false && task.turn_name !== null;

/** The order of what has no time: what is on all day, what is to be done, then the habits. */
const UNTIMED: Topic[] = ['calendar', 'food', 'car', 'chores', 'training', 'habits'];

type Source = Pick<TodaySource, 'id' | 'kind' | 'name' | 'open_url'>;
const from = (source: Source) => ({ topic: TOPIC[source.kind], name: source.name, openUrl: source.open_url });
const minuteOf = (moment: string) => Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16));
const endOn = (day: string, ends: string) => (ends.slice(0, 10) === day ? minuteOf(ends) : 24 * 60);

function mealEntry(source: Source, meal: Meal, index: number, t: Messages): Entry {
  return {
    ...from(source),
    key: `m${source.id}-${index}`,
    part: meal.daytime ? partOf(MEAL_MINUTE[meal.daytime] / 60) : 'untimed',
    minute: meal.daytime ? MEAL_MINUTE[meal.daytime] : 0,
    title: meal.title ?? t.today.mealKind(meal.kind),
    meta: joined([meal.slot, meal.kind === 'leftovers' && t.today.leftovers]),
    path: meal.path,
    done: meal.done,
  };
}

function choreEntry(source: Source, task: Chore, index: number, t: Messages): Entry {
  return {
    ...from(source),
    key: `c${source.id}-${index}`,
    part: 'untimed',
    minute: 0,
    title: task.title,
    meta: joined([task.list, task.turn_name && t.today.turn(task.turn_name)]),
    path: task.path,
  };
}

function eventEntry(source: Source, event: CalendarEvent, index: number, day: string, t: Messages, f: Format): Entry {
  // Only what begins on this day has an hour on it; the rest is on all day, or since yesterday
  const begins = event.starts_at !== null && event.starts_on === day ? event.starts_at : null;
  return {
    ...from(source),
    key: `e${source.id}-${index}`,
    part: begins ? partOf(minuteOf(begins) / 60) : 'untimed',
    minute: begins ? minuteOf(begins) : 0,
    title: event.title ?? t.today.untitled,
    meta: joined([eventTime(event, day, t, f), event.location, source.name]),
    path: null,
    clock: begins ? { from: minuteOf(begins), to: endOn(day, event.ends_at ?? begins), title: event.title ?? t.today.untitled, place: event.location, yours: true } : undefined,
  };
}

const yours = (t: Messages) => <span className="badge info">{t.today.you}</span>;

/**
 * Everything the apps say about today, each entry in the part of the day it belongs to. Nothing is
 * given a time it does not have: a chore, a habit and a meal without a time of day stand under "no
 * time set".
 */
export function todayEntries(day: Today, t: Messages, f: Format): Entry[] {
  const entries: Entry[] = [];
  for (const source of day.sources) {
    source.calendar?.events.forEach((event, index) => {
      if (isOn(event, day.date)) entries.push(eventEntry(source, event, index, day.date, t, f));
    });
    source.kitchen?.meals.forEach((meal, index) => entries.push(mealEntry(source, meal, index, t)));
    source.car?.reservations.forEach((reservation, index) => {
      const starts = reservation.starts_at.slice(0, 10);
      if (starts > day.date) return;
      // One that began on a day before is running since the morning
      const today = starts === day.date;
      const minute = today ? minuteOf(reservation.starts_at) : 0;
      entries.push({
        ...from(source),
        key: `r${source.id}-${index}`,
        part: partOf(minute / 60),
        minute,
        title:
          today && reservation.ends_at.slice(0, 10) === starts
            ? `${f.clock(reservation.starts_at)}–${f.clock(reservation.ends_at)}`
            : `${today ? f.clock(reservation.starts_at) : f.short(reservation.starts_at)} – ${f.short(reservation.ends_at)} ${f.clock(reservation.ends_at)}`,
        meta: joined([reservation.car, !reservation.mine && reservation.name]),
        path: reservation.path,
        clock: { from: minute, to: endOn(day.date, reservation.ends_at), title: reservation.car, place: null, yours: reservation.mine },
        tail: reservation.mine ? yours(t) : undefined,
        others: !reservation.mine,
      });
    });
    source.car?.open_trips.forEach((trip, index) =>
      entries.push({
        ...from(source),
        key: `t${source.id}-${index}`,
        part: 'untimed',
        minute: 0,
        title: t.today.tripOpen,
        meta: joined([trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))]),
        path: trip.path,
        tail: <span className="tail">{t.today.since(f.short(trip.date))}</span>,
        others: !trip.mine,
      }),
    );
    source.chores?.due.forEach((task, index) => entries.push({ ...choreEntry(source, task, index, t), chore: { source, chores: source.chores!, task }, others: othersTurn(task) }));
    source.training?.sessions.forEach((session, index) =>
      entries.push({ ...from(source), key: `s${source.id}-${index}`, part: 'untimed', minute: 0, title: sessionTitle(session, t), meta: sessionMeta(session, t, f), path: session.path, done: session.done }),
    );
    source.habits?.items.forEach((item, index) =>
      entries.push({
        ...from(source),
        key: `h${source.id}-${item.id ?? index}`,
        part: 'untimed',
        minute: 0,
        title: item.name,
        meta: habitMeta(item, t),
        path: null,
        done: item.done,
        habit: item.id === null ? undefined : { source, item },
      }),
    );
  }
  return entries.map((entry) => (entry.part === 'untimed' ? { ...entry, minute: UNTIMED.indexOf(entry.topic) } : entry));
}

/** From the evening on: what the apps already know about tomorrow, and how much more there is. */
export function tomorrowEntries(day: Today, tomorrow: string, t: Messages, f: Format): { entries: Entry[]; more: number } {
  const entries: Entry[] = [];
  let more = 0;
  for (const source of day.sources) {
    source.calendar?.events.forEach((event, index) => {
      if (isOn(event, tomorrow)) entries.push(eventEntry(source, event, index, tomorrow, t, f));
    });
    source.tomorrow?.meals?.forEach((meal, index) => entries.push(mealEntry(source, meal, index, t)));
    source.car?.reservations.forEach((reservation, index) => {
      if (reservation.starts_at.slice(0, 10) !== tomorrow) return;
      const sameDay = reservation.ends_at.slice(0, 10) === tomorrow;
      entries.push({
        ...from(source),
        key: `r${source.id}-${index}`,
        part: 'untimed',
        minute: 0,
        title: sameDay ? `${f.clock(reservation.starts_at)}–${f.clock(reservation.ends_at)}` : `${f.clock(reservation.starts_at)} – ${f.short(reservation.ends_at)} ${f.clock(reservation.ends_at)}`,
        meta: joined([reservation.car, !reservation.mine && reservation.name]),
        path: reservation.path,
        tail: reservation.mine ? yours(t) : undefined,
      });
    });
    if (source.tomorrow?.chores) {
      source.tomorrow.chores.forEach((task, index) => entries.push(choreEntry(source, task, index, t)));
      more += source.tomorrow.chores_count - source.tomorrow.chores.length;
    }
  }
  return { entries, more };
}

/** Another day than today, as the week knows it. */
export function otherEntries(days: Days, day: string, t: Messages, f: Format): Entry[] {
  return dayItems(days, t, f)
    .filter((item) => item.day === day)
    .map((item) => ({
      ...from(item.source),
      key: item.key,
      // Whole days stand before the first minute, what has no time after the last one
      part: item.order >= 0 && item.order < 24 * 60 ? partOf(item.order / 60) : 'untimed',
      minute: item.order,
      title: item.title,
      meta: item.meta,
      path: item.path,
      done: item.done,
    }));
}

/** What is behind: ticked off, eaten, or its hours are over. `minute`: now. */
export const isOver = (entry: Entry, minute: number) => entry.done === true || (entry.clock !== undefined && (entry.clock.to < minute || (entry.clock.to === minute && entry.clock.from < minute)));

/** The next thing with an hour on it that is still to begin, and is not only somebody else's. */
export function nextOf(entries: Entry[], minute: number): (Entry & { clock: Clock }) | null {
  const ahead = entries.filter((entry): entry is Entry & { clock: Clock } => entry.clock !== undefined && entry.clock.yours && entry.clock.from > minute);
  return ahead.sort((a, b) => a.clock.from - b.clock.from)[0] ?? null;
}

// ---------- How a day is counted, for the board and the row of days ----------

export interface DayCounts {
  habits: { done: number; due: number };
  chores: { done: number; due: number };
}

/** The day before and after today, from what the week knows. */
export function countsOf(days: Days | undefined, day: string): DayCounts {
  const counts: DayCounts = { habits: { done: 0, due: 0 }, chores: { done: 0, due: 0 } };
  for (const source of days?.sources ?? []) {
    const habits = source.habits.find((entry) => entry.date === day);
    counts.habits.done += habits?.done ?? 0;
    counts.habits.due += habits?.due ?? 0;
    const tasks = source.tasks.filter((task) => task.day === day);
    counts.chores.done += tasks.filter((task) => task.done).length;
    counts.chores.due += tasks.length;
  }
  return counts;
}

/** Today: as fresh as the last tick. Shopping is a list, not part of the day's work. */
export function countsToday(day: Today): DayCounts {
  const counts: DayCounts = { habits: { done: 0, due: 0 }, chores: { done: 0, due: 0 } };
  for (const { habits, chores } of day.sources) {
    counts.habits.done += habits?.done ?? 0;
    counts.habits.due += habits?.due ?? 0;
    counts.chores.done += chores?.done ?? 0;
    counts.chores.due += (chores?.done ?? 0) + (chores?.due_count ?? 0);
  }
  return counts;
}

/** What is still open for this person today, and how much of it is overdue: what is somebody else's turn is not. */
export function openToday(day: Today): { open: number; overdue: number } {
  const { habits, chores } = countsToday(day);
  const others = day.sources.flatMap((source) => source.chores?.due ?? []).filter((task) => !task.done && othersTurn(task));
  return {
    open: habits.due - habits.done + chores.due - chores.done - others.length,
    overdue: day.sources.reduce((sum, source) => sum + (source.chores?.overdue_count ?? 0), 0) - others.filter((task) => task.overdue_days > 0).length,
  };
}

/** The days around today that Today can show: two back, four ahead. */
export const daysAround = (today: string) => Array.from({ length: 7 }, (_, index) => addDays(today, index - 2));
