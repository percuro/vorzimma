import type { CalendarEvent, Days, DaysSource, Session } from './types';
import type { Messages } from '../i18n';
import { addDays } from './dates';
import type { Format } from './format';

/** What the apps and calendars say about several days, as entries of single days (Week, Planner), and
 * the few pieces Today shares with them. */

type Words = string | false | null | undefined;
export const joined = (words: Words[]) => words.filter(Boolean).join(' · ');

// Where a meal stands among entries that have a time: breakfast early, lunch at noon, dinner at six
export const MEAL_MINUTE = { morning: 7 * 60, midday: 12 * 60, evening: 18 * 60 } as const;

type Span = Pick<CalendarEvent, 'starts_on' | 'ends_on' | 'starts_at' | 'ends_at'>;

export const isOn = (span: Span, day: string) => span.starts_on <= day && span.ends_on >= day;

/** When an event is on, on this day: "15:00–15:30", "until 10:00", "all day", "all day, until Fri 18 Dec". */
export function eventTime(event: Span, day: string, t: Messages, f: Format): string {
  const later = event.ends_on > day;
  if (event.starts_at && event.ends_at) {
    const started = event.starts_on < day;
    if (started && later) return t.today.allDay;
    if (started) return t.today.until(f.clock(event.ends_at));
    if (later) return `${f.clock(event.starts_at)} – ${f.short(event.ends_at)} ${f.clock(event.ends_at)}`;
    return event.ends_at === event.starts_at ? f.clock(event.starts_at) : `${f.clock(event.starts_at)}–${f.clock(event.ends_at)}`;
  }
  return later ? `${t.today.allDay}, ${t.today.until(f.short(event.ends_on))}` : t.today.allDay;
}

/** The same for a narrow column: "15:00", "14:00–18:00", "until 09:00"; nothing for a whole day. */
function shortTime(span: Span, day: string, withEnd: boolean, t: Messages, f: Format): string {
  if (!span.starts_at || !span.ends_at) return '';
  const begins = span.starts_on === day;
  const ends = span.ends_on === day;
  if (begins && ends) return withEnd ? `${f.clock(span.starts_at)}–${f.clock(span.ends_at)}` : f.clock(span.starts_at);
  if (begins) return t.days.from(f.clock(span.starts_at));
  return ends ? t.today.until(f.clock(span.ends_at)) : '';
}

/** The days of one entry that goes on over several of them; null for a single day. */
const runOf = (id: string, span: Span, t: Messages, f: Format): DayItem['run'] =>
  span.ends_on === span.starts_on ? null : { id, until: span.ends_on, hours: span.starts_at ? eventTime(span, span.starts_on, t, f) : '' };

/** "Run, easy" */
export const sessionTitle = ({ sport, kind }: Pick<Session, 'sport' | 'kind'>, t: Messages) =>
  kind && kind !== 'strength' ? `${t.training.sports[sport]}, ${t.training.kinds[kind]}` : t.training.sports[sport];

/** "1:15 h · 31 km" */
export const sessionMeta = ({ minutes, meters }: Pick<Session, 'minutes' | 'meters'>, t: Messages, f: Format) =>
  joined([t.training.time(minutes), meters !== null && meters > 0 && `${f.number(Math.round(meters / 100) / 10)} km`]);

export interface DayItem {
  key: string;
  day: string;
  source: DaysSource;
  /** Minutes of the day; whole days before, what has no time after everything else */
  order: number;
  /** In a list of one day */
  title: string;
  meta: string;
  /** What stands beside the title in a table: "15:00", "14:00–18:00", "45 min", which meal where there are several */
  time: string;
  /** One of several days in a row of the same entry: what they share, its last day, and its hours if it has any */
  run: { id: string; until: string; hours: string } | null;
  path: string | null;
  /** Ticked off or eaten, as the app says */
  done: boolean;
  overdue: boolean;
  /** Belongs into "Coming up": not a meal, not one more date of something that repeats */
  notable: boolean;
}

const WHOLE_DAY = -1;
const NO_TIME = 24 * 60;

const minuteOf = (moment: string) => Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16));

/** Every day from `start` to `end` on which the span is. */
function daysOf(span: Span, start: string, end: string): string[] {
  const days: string[] = [];
  const last = span.ends_on < end ? span.ends_on : end;
  for (let day = span.starts_on > start ? span.starts_on : start; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
}

export function dayItems(days: Days, t: Messages, f: Format): DayItem[] {
  const items: DayItem[] = [];
  for (const source of days.sources) {
    source.events.forEach((event, index) => {
      const title = event.title ?? t.today.untitled;
      for (const day of daysOf(event, days.start, days.end)) {
        const begins = event.starts_at !== null && event.starts_on === day;
        items.push({
          key: `e${source.id}-${index}-${day}`, day, source, title, path: null, done: false, overdue: false,
          order: begins ? minuteOf(event.starts_at!) : WHOLE_DAY,
          meta: joined([eventTime(event, day, t, f), event.location, source.name]),
          time: shortTime(event, day, false, t, f),
          run: runOf(`e${source.id}-${index}`, event, t, f),
          notable: event.starts_on === day,
        });
      }
    });
    // "Abend" beside every dinner says nothing
    const severalMeals = new Set(source.meals.map((meal) => meal.slot)).size > 1;
    source.meals.forEach((meal, index) => {
      const title = meal.title ?? t.today.mealKind(meal.kind);
      items.push({
        key: `m${source.id}-${index}`, day: meal.day, source, title, time: severalMeals ? meal.slot ?? '' : '', run: null, path: meal.path, done: meal.done, overdue: false,
        order: meal.daytime ? MEAL_MINUTE[meal.daytime] : NO_TIME + 1,
        meta: joined([meal.slot, meal.kind === 'leftovers' && meal.title !== null && t.today.leftovers]),
        notable: false,
      });
    });
    source.reservations.forEach((reservation, index) => {
      const span = {
        starts_on: reservation.starts_at.slice(0, 10),
        // Until midnight is still the day before
        ends_on: reservation.ends_at.slice(11, 16) === '00:00' ? addDays(reservation.ends_at.slice(0, 10), -1) : reservation.ends_at.slice(0, 10),
        starts_at: reservation.starts_at,
        ends_at: reservation.ends_at,
      };
      const who = reservation.mine ? t.today.you : reservation.name;
      for (const day of daysOf(span, days.start, days.end)) {
        items.push({
          key: `r${source.id}-${index}-${day}`, day, source, path: reservation.path, done: false, overdue: false,
          order: span.starts_on === day ? minuteOf(span.starts_at) : WHOLE_DAY,
          title: `${reservation.car}: ${who}`,
          meta: eventTime(span, day, t, f),
          time: shortTime(span, day, true, t, f) || t.today.allDay,
          run: runOf(`r${source.id}-${index}`, span, t, f),
          notable: span.starts_on === day,
        });
      }
    });
    source.tasks.forEach((task, index) => {
      items.push({
        key: `t${source.id}-${index}`, day: task.day, source, title: task.title, time: '', run: null, path: task.path, done: task.done,
        overdue: task.overdue_days > 0, order: NO_TIME,
        meta: joined([task.list, task.name && (task.done ? t.days.doneBy(task.name) : t.today.turn(task.name)), task.overdue_days > 0 && t.today.overdue(task.overdue_days)]),
        notable: !task.done && !task.expected,
      });
    });
  }
  for (const source of days.sources) {
    source.sessions.forEach((session, index) => {
      const title = sessionTitle(session, t);
      items.push({
        key: `s${source.id}-${index}`, day: session.day, source, title, time: t.training.time(session.minutes), run: null, path: session.path, done: session.done, overdue: false,
        order: NO_TIME, meta: sessionMeta(session, t, f), notable: false,
      });
    });
  }
  return items.sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);
}

/** How far "Coming up" and the search look */
export const AHEAD_DAYS = 60;

/** What is worth knowing ahead: of what repeats only the next time. */
export function comingUp(items: DayItem[], limit: number): DayItem[] {
  const seen = new Set<string>();
  return items
    .filter((item) => {
      if (!item.notable) return false;
      if (item.source.kind !== 'calendar') return true;
      const name = `${item.source.id} ${item.title}`;
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, limit);
}
