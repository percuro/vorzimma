import type { ReactNode } from 'react';
import { TOPIC, type Topic } from '../../lib/topics';
import type { CalendarEvent, Chore, ChoresToday, Days, HabitItem, Meal, Today, TodaySource } from '../../lib/types';
import type { Messages } from '../../i18n';
import type { Format } from '../../lib/format';
import { addDays } from '../../lib/dates';
import { dayItems, eventTime, isOn, joined, MEAL_MINUTE, sessionMeta, sessionTitle } from '../../lib/dayItems';

export type Part = 'morning' | 'afternoon' | 'evening' | 'untimed';
export const PARTS: Part[] = ['morning', 'afternoon', 'evening', 'untimed'];

/** Before noon, until five, after: the same three parts the greeting knows. */
export function partOf(hour: number): Exclude<Part, 'untimed'> {
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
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
  tail?: ReactNode;
  /** A habit that can be ticked off right here */
  habit?: { source: TodaySource; item: HabitItem };
  /** A chore, with what can be done with it here */
  chore?: { source: TodaySource; chores: ChoresToday; task: Chore };
}

type Source = Pick<TodaySource, 'id' | 'kind' | 'name' | 'open_url'>;
const from = (source: Source) => ({ topic: TOPIC[source.kind], name: source.name, openUrl: source.open_url });
const minuteOf = (moment: string) => Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16));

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
  };
}

const yours = (t: Messages) => <span className="badge info">{t.today.you}</span>;

/** What a habit says under its name: its amount as it stands now, or pomale's words. */
export const habitMeta = (habit: HabitItem, t: Messages) =>
  habit.target !== null ? t.tick.amount(habit.value ?? 0, habit.target, habit.unit) : habit.done ? '' : (habit.progress ?? '');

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
        tail: reservation.mine ? yours(t) : undefined,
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
      }),
    );
    source.chores?.due.forEach((task, index) => entries.push({ ...choreEntry(source, task, index, t), chore: { source, chores: source.chores!, task } }));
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
  return entries;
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

// ---------- How a day is counted, for the dial and the row of days ----------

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

/** One mark on the dial per habit and chore: whether it is done, in the order the page shows them. */
export function flagsOf(counts: DayCounts, day?: Today): boolean[] {
  const row = ({ done, due }: { done: number; due: number }) => Array.from({ length: due }, (_, index) => index < done);
  const items = day?.sources.flatMap((source) => source.habits?.items ?? []) ?? [];
  // The habits by name, where pomale names all of them: the mark that lights up is the one just ticked off
  const habits = items.length === counts.habits.due ? items.map((item) => item.done) : row(counts.habits);
  return [...habits, ...row(counts.chores)];
}

/** The days around today that Today can show: two back, four ahead. */
export const daysAround = (today: string) => Array.from({ length: 7 }, (_, index) => addDays(today, index - 2));
