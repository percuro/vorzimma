import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CalendarEvent, CarToday, Chore, ChoresToday, HabitsToday, KitchenToday, Meal, Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useToday } from '../hooks/useToday';
import { useFormat } from '../hooks/useFormat';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { ChevronRightIcon } from '../components/Icons';
import type { Format } from '../lib/format';
import { addDays, daysBetween } from '../lib/dates';
import { appHref } from '../lib/openApp';

/**
 * The household's day as panes: the board with today in a sentence, the day itself in its parts
 * (morning, afternoon, evening, and what has no time), then one pane per app with its number and a
 * small chart, and from the evening on tomorrow. Read only; the head of a pane opens the app, a row
 * the entry itself where the app has a page for it.
 */
export function TodayPage() {
  const t = useT();
  const me = useSession();
  const { today, retry } = useToday();
  const waiting = queryState([today], today.data !== undefined);
  if (waiting) {
    return (
      <>
        <h1 className="sr-only">{t.today.title}</h1>
        {waiting}
      </>
    );
  }
  const day = today.data!;
  const calendars = day.sources.filter((source) => source.kind === 'calendar');
  return (
    <>
      <div className="mosaic">
        <Board day={day} name={me.display_name} />
        <DayPane day={day} />
        <TomorrowPane day={day} />
        {day.sources.map((source) =>
          source.kind !== 'calendar' ? (
            <SourcePane key={source.id} source={source} day={day.date} admin={me.role === 'admin'} onRetry={retry} />
          ) : (
            // All calendars in one pane, where the first of them stands
            source.id === calendars[0].id && <CalendarPane key="calendar" sources={calendars} day={day.date} admin={me.role === 'admin'} onRetry={retry} />
          ),
        )}
      </div>
      {day.sources.length === 0 && <NoApps admin={me.role === 'admin'} />}
    </>
  );
}

/** The one highlighted card: the day, a greeting and what is open, in one sentence. */
function Board({ day, name }: { day: Today; name: string }) {
  const t = useT();
  const f = useFormat();
  return (
    <section className="card feature board pane wide">
      <p className="day">{f.long(day.date)}</p>
      <h1 data-title={t.today.title}>{t.today.greeting(new Date().getHours(), name)}</h1>
      <p className="sum">{summary(day, t, f)}</p>
    </section>
  );
}

/** "Still open today: 3 chores, one of them overdue, and 2 habits. Next up: goulash. The car is yours today from 14:00." */
function summary(day: Today, t: Messages, f: Format): ReactNode {
  const parts: ReactNode[] = [];
  let next: string | null = null;
  let car: string | null = null;
  let quiet = 0;
  let event: CalendarEvent | null = null;
  const now = clockNow();
  for (const source of day.sources) {
    // Why a calendar cannot be read stands on its pane
    if (source.status === 'error' && source.kind !== 'calendar') quiet += 1;
    for (const found of source.calendar?.events ?? []) {
      if (found.starts_at?.slice(0, 10) !== day.date || found.starts_at.slice(11, 16) < now) continue;
      if (!event || found.starts_at < event.starts_at!) event = found;
    }
    if (source.chores && source.chores.due_count > 0) {
      const { due_count: count, overdue_count: overdue } = source.chores;
      parts.push(
        <span key={`c${source.id}`}><b>{count}</b> {t.today.choresWord(count)}{overdue > 0 && t.today.overdueNote(overdue)}</span>,
      );
    }
    if (source.habits && source.habits.open_count > 0) {
      parts.push(<span key={`h${source.id}`}><b>{source.habits.open_count}</b> {t.today.habitsWord(source.habits.open_count)}</span>);
    }
    if (source.kitchen) {
      if (source.kitchen.shopping_count > 0) {
        parts.push(<span key={`s${source.id}`}><b>{source.kitchen.shopping_count}</b> {t.today.shoppingWord(source.kitchen.shopping_count)}</span>);
      }
      next ??= source.kitchen.meals.find((meal) => !meal.done && meal.title)?.title ?? null;
    }
    if (source.car) {
      if (source.car.open_trips.some((trip) => trip.mine)) car ??= t.today.myTripOpen;
      const mine = source.car.reservations.find((r) => r.mine && r.starts_at.slice(0, 10) === day.date);
      if (mine) car ??= t.today.myCarToday(f.clock(mine.starts_at));
    }
  }
  const sentences: ReactNode[] = [];
  if (parts.length) {
    sentences.push(<span key="open">{t.today.stillOpen} {join(parts, t.today.and)}.</span>);
  }
  if (next) sentences.push(<span key="next"> {t.today.nextMeal} <b>{next}</b>.</span>);
  if (event) sentences.push(<span key="event"> {t.today.nextEvent(f.clock(event.starts_at!))} <b>{event.title ?? t.today.untitled}</b>.</span>);
  if (car) sentences.push(<span key="car"> {car}</span>);
  if (quiet) sentences.push(<span key="quiet"> {t.today.quietApps(quiet)}</span>);
  if (!sentences.length) return t.today.nothingOpen;
  return sentences;
}

/** The device's clock, as the times of the entries are written: "14:05" */
function clockNow(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function join(parts: ReactNode[], and: string): ReactNode[] {
  return parts.flatMap((part, index) => {
    if (index === 0) return [part];
    return [index === parts.length - 1 ? ` ${and} ` : ', ', part];
  });
}

export function NoApps({ admin }: { admin: boolean }) {
  const t = useT();
  return (
    <div className="empty">
      <p>{t.today.noApps}</p>
      {admin ? <Link className="button" to="/admin?tab=apps">{t.today.addApps}</Link> : <p className="subtle">{t.today.noAppsAskAdmin}</p>}
    </div>
  );
}

const TITLES = { kochma: 'kitchen', pomale: 'habits', machma: 'chores', fahrma: 'car', calendar: 'calendar' } as const;

// ---------- The day in its parts ----------

type Part = 'morning' | 'afternoon' | 'evening' | 'untimed';
const PARTS: Part[] = ['morning', 'afternoon', 'evening', 'untimed'];
const MEAL_PART = { morning: 'morning', midday: 'afternoon', evening: 'evening' } as const;
// Where a meal stands among the entries of its part that have a time: breakfast early, lunch at noon, dinner at six
const MEAL_MINUTE = { morning: 7 * 60, midday: 12 * 60, evening: 18 * 60 } as const;

/** Before noon, until five, after: the same three parts the greeting knows. */
function partOf(hour: number): Exclude<Part, 'untimed'> {
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

interface Entry {
  key: string;
  source: TodaySource;
  part: Part;
  /** Minutes of the day, to order what has a time within its part */
  minute: number;
  title: string;
  meta: string;
  path: string | null;
  done?: boolean;
  tail?: ReactNode;
}

type Words = string | false | null | undefined;
const joined = (words: Words[]) => words.filter(Boolean).join(' · ');

function mealEntry(source: TodaySource, meal: Meal, index: number, t: Messages): Entry {
  return {
    key: `m${source.id}-${index}`,
    source,
    part: meal.daytime ? MEAL_PART[meal.daytime] : 'untimed',
    minute: meal.daytime ? MEAL_MINUTE[meal.daytime] : 0,
    title: meal.title ?? t.today.mealKind(meal.kind),
    meta: joined([meal.slot, meal.kind === 'leftovers' && t.today.leftovers]),
    path: meal.path,
    done: meal.done,
  };
}

function choreEntry(source: TodaySource, task: Chore, index: number, t: Messages, tomorrow = false): Entry {
  const late = task.overdue_days > 0;
  return {
    key: `c${source.id}-${index}`,
    source,
    part: 'untimed',
    minute: 0,
    title: task.title,
    meta: joined([task.list, task.turn_name && t.today.turn(task.turn_name)]),
    path: task.path,
    tail: tomorrow ? undefined : late ? (
      <span className="tail overdue">
        <span className="sr-only">{t.today.overdueLabel}, </span>
        {t.today.overdue(task.overdue_days)}
      </span>
    ) : (
      <span className="tail">{t.today.dueToday}</span>
    ),
  };
}

/** When an event is on, on this day: "15:00–15:30", "until 10:00", "all day", "all day, until Fri 18 Dec". */
function eventTime(event: CalendarEvent, day: string, t: Messages, f: Format): string {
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

function eventEntry(source: TodaySource, event: CalendarEvent, index: number, day: string, t: Messages, f: Format): Entry {
  // Only what begins on this day has an hour on it; the rest is on all day, or since yesterday
  const begins = event.starts_at !== null && event.starts_on === day ? event.starts_at : null;
  const hour = begins ? Number(begins.slice(11, 13)) : 0;
  return {
    key: `e${source.id}-${index}`,
    source,
    part: begins ? partOf(hour) : 'untimed',
    minute: begins ? hour * 60 + Number(begins.slice(14, 16)) : 0,
    title: event.title ?? t.today.untitled,
    meta: joined([eventTime(event, day, t, f), event.location, source.name]),
    path: null,
  };
}

const isOn = (event: CalendarEvent, day: string) => event.starts_on <= day && event.ends_on >= day;

/**
 * Everything the apps say about one day, each entry in the part of the day it belongs to. Nothing
 * is given a time it does not have: a chore, a habit and a meal without a time of day stand under
 * "no time set".
 */
function dayEntries(day: Today, t: Messages, f: Format): Entry[] {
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
      const hour = starts === day.date ? Number(reservation.starts_at.slice(11, 13)) : 0;
      const sameDay = reservation.ends_at.slice(0, 10) === starts;
      entries.push({
        key: `r${source.id}-${index}`,
        source,
        part: partOf(hour),
        minute: starts === day.date ? hour * 60 + Number(reservation.starts_at.slice(14, 16)) : 0,
        title:
          starts === day.date && sameDay
            ? `${f.clock(reservation.starts_at)}–${f.clock(reservation.ends_at)}`
            : `${starts === day.date ? f.clock(reservation.starts_at) : f.short(reservation.starts_at)} – ${f.short(reservation.ends_at)} ${f.clock(reservation.ends_at)}`,
        meta: joined([reservation.car, !reservation.mine && reservation.name]),
        path: reservation.path,
        tail: reservation.mine ? <span className="badge info">{t.today.you}</span> : undefined,
      });
    });
    source.car?.open_trips.forEach((trip, index) =>
      entries.push({
        key: `t${source.id}-${index}`,
        source,
        part: 'untimed',
        minute: 0,
        title: t.today.tripOpen,
        meta: joined([trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))]),
        path: trip.path,
        tail: <span className="tail">{t.today.since(f.short(trip.date))}</span>,
      }),
    );
    source.chores?.due.forEach((task, index) => entries.push(choreEntry(source, task, index, t)));
    source.habits?.open.forEach((habit, index) =>
      entries.push({ key: `h${source.id}-${index}`, source, part: 'untimed', minute: 0, title: habit.name, meta: habit.progress ?? '', path: null }),
    );
  }
  return entries;
}

/** A row of the day or of tomorrow: the app it comes from as its mark, and a link where the entry has a page. */
function EntryRow({ entry }: { entry: Entry }) {
  const t = useT();
  const inner = (
    <>
      <AppMark kind={entry.source.kind} className="app-mark small" />
      <span className="main">
        <span className="title">{entry.title}</span>
        {entry.meta && <div className="meta">{entry.meta}</div>}
        {entry.done && <span className="sr-only"> · {t.today.eaten}</span>}
      </span>
      {entry.tail}
    </>
  );
  const className = entry.done ? 'row done' : 'row';
  if (!entry.path) {
    return (
      <li className={className}>
        {inner}
        {entry.source.kind !== 'calendar' && <span className="sr-only">({entry.source.name})</span>}
      </li>
    );
  }
  return (
    <li>
      <a className={className} href={appHref(entry.source.open_url, entry.path)}>
        {inner}
        <span className="sr-only">{t.nav.openApp(entry.source.name)}</span>
        <ChevronRightIcon />
      </a>
    </li>
  );
}

/** What the apps cut off: "and 3 more in machma". */
function moreLines(day: Today, t: Messages): string[] {
  const lines: string[] = [];
  for (const source of day.sources) {
    const more = (source.chores ? source.chores.due_count - source.chores.due.length : 0) + (source.habits ? source.habits.open_count - source.habits.open.length : 0);
    if (more > 0) lines.push(t.tasks.moreIn(more, source.name));
  }
  return lines;
}

/** The day in its parts, the part of this hour set apart. Without anything on, the pane is left out: the board says so. */
function DayPane({ day }: { day: Today }) {
  const t = useT();
  const f = useFormat();
  const entries = dayEntries(day, t, f);
  if (entries.length === 0) return null;
  const now = partOf(new Date().getHours());
  const more = moreLines(day, t);
  return (
    <section className="card pane tall" style={{ '--rows': 3 } as CSSProperties} aria-labelledby="day-title">
      <div className="pane-head"><h2 id="day-title">{t.today.dayTitle}</h2></div>
      <ol className="dayparts">
        {PARTS.map((part) => {
          const rows = entries.filter((entry) => entry.part === part).sort((a, b) => a.minute - b.minute);
          if (rows.length === 0) return null;
          return (
            <li key={part} className={part === now ? 'now' : undefined}>
              <h3>{t.today.parts[part]}{part === now && <span className="badge accent">{t.today.now}</span>}</h3>
              <ul className="list">{rows.map((entry) => <EntryRow key={entry.key} entry={entry} />)}</ul>
            </li>
          );
        })}
      </ol>
      {more.length > 0 && <p className="foot">{more.join(' · ')}</p>}
    </section>
  );
}

/** From the evening on: what the apps already know about tomorrow. Left out while nobody knows anything. */
function TomorrowPane({ day }: { day: Today }) {
  const t = useT();
  const f = useFormat();
  if (!day.tomorrow) return null;
  const tomorrow = day.tomorrow;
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
        key: `r${source.id}-${index}`,
        source,
        part: 'untimed',
        minute: 0,
        title: sameDay ? `${f.clock(reservation.starts_at)}–${f.clock(reservation.ends_at)}` : `${f.clock(reservation.starts_at)} – ${f.short(reservation.ends_at)} ${f.clock(reservation.ends_at)}`,
        meta: joined([reservation.car, !reservation.mine && reservation.name]),
        path: reservation.path,
        tail: reservation.mine ? <span className="badge info">{t.today.you}</span> : undefined,
      });
    });
    if (source.tomorrow?.chores) {
      source.tomorrow.chores.forEach((task, index) => entries.push(choreEntry(source, task, index, t, true)));
      more += source.tomorrow.chores_count - source.tomorrow.chores.length;
    }
  }
  if (entries.length === 0) return null;
  return (
    <section className="card pane" aria-labelledby="tomorrow-title">
      <div className="pane-head"><h2 id="tomorrow-title">{t.today.tomorrowTitle(f.long(tomorrow))}</h2></div>
      <ul className="list">{entries.map((entry) => <EntryRow key={entry.key} entry={entry} />)}</ul>
      {more > 0 && <p className="foot">{t.today.more(more)}</p>}
    </section>
  );
}

// ---------- One pane per app ----------

/** One app: the head opens it, below its number and what it says about today, or why it says nothing. */
function SourcePane({ source, day, admin, onRetry }: { source: TodaySource; day: string; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const title = t.today.cardTitle[TITLES[source.kind]];
  return (
    <section className="card pane" aria-label={title}>
      <a className="pane-head" href={appHref(source.open_url)}>
        <AppMark kind={source.kind} />
        <h2>{title}<span className="sr-only">: {t.nav.openApp(source.name)}</span></h2>
        <ChevronRightIcon />
      </a>
      {source.habits && <Habits habits={source.habits} />}
      {source.kitchen && <Kitchen source={source} kitchen={source.kitchen} day={day} />}
      {source.chores && <Chores chores={source.chores} />}
      {source.car && <Car source={source} car={source.car} day={day} />}
      {source.status !== 'ok' && <Missing source={source} admin={admin} onRetry={onRetry} />}
    </section>
  );
}

/** The household's calendars together: what is on today and tomorrow, and which of them cannot be read. */
function CalendarPane({ sources, day, admin, onRetry }: { sources: TodaySource[]; day: string; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const f = useFormat();
  const next = addDays(day, 1);
  const readable = sources.filter((source) => source.calendar);
  const more = readable.reduce((sum, source) => sum + source.calendar!.events_count - source.calendar!.events.length, 0);
  const groups = [day, next].map((date) => ({
    date,
    entries: readable
      .flatMap((source) => source.calendar!.events.filter((event) => isOn(event, date)).map((event, index) => eventEntry(source, event, index, date, t, f)))
      // What is on all day first, then by the clock
      .sort((a, b) => Number(a.part !== 'untimed') - Number(b.part !== 'untimed') || a.minute - b.minute),
  }));
  return (
    <section className="card pane" aria-labelledby="calendar-title">
      <div className="pane-head"><AppMark kind="calendar" /><h2 id="calendar-title">{t.today.cardTitle.calendar}</h2></div>
      {groups.map(({ date, entries }) => entries.length > 0 && (
        <div key={date}>
          <h3 className="day-label">{date === day ? t.today.title : t.today.tomorrow}</h3>
          <ul className="list">
            {entries.map((entry) => (
              <li key={entry.key} className="row">
                <span className="main"><span className="title">{entry.title}</span><div className="meta">{entry.meta}</div></span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {readable.length > 0 && groups.every(({ entries }) => entries.length === 0) && <p className="foot">{t.today.noEvents}</p>}
      {more > 0 && <p className="foot">{t.today.moreEvents(more)}</p>}
      {sources.filter((source) => source.status !== 'ok').map((source) => (
        <div key={source.id} className="state">
          <p><span className="badge warn">{t.today.calendarProblem.badge}</span></p>
          <p>{t.today.calendarProblem.text(source.name, source.reason ?? 'unreachable')}</p>
          {admin && source.reason !== 'timeout' && source.reason !== 'unreachable'
            ? <Link className="button small" to="/admin?tab=apps">{t.today.missing.toAdmin}</Link>
            : <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>}
        </div>
      ))}
    </section>
  );
}

/**
 * A row of a pane. Where the entry has a page of its own in the app, the whole row is the link to
 * it, with the chevron that says so; otherwise it is only read.
 */
function Row({ source, path, className = 'row', children }: { source: TodaySource; path: string | null; className?: string; children: ReactNode }) {
  const t = useT();
  if (!path) return <li className={className}>{children}</li>;
  return (
    <li>
      <a className={className} href={appHref(source.open_url, path)}>
        {children}
        <span className="sr-only">{t.nav.openApp(source.name)}</span>
        <ChevronRightIcon />
      </a>
    </li>
  );
}

/** How many of today's habits are done, and the week behind it. The habits themselves stand in the day. */
function Habits({ habits }: { habits: HabitsToday }) {
  const t = useT();
  if (habits.due === 0) return <p className="foot">{t.today.noHabitsDue}</p>;
  const week = habits.last_days.length === 7 && habits.last_days.some((day) => day.due > 0);
  return (
    <>
      <div>
        <p className="reading"><b className="figure">{habits.done}</b><span>{t.today.ofDueToday(habits.due)}</span></p>
        {!week && <Share done={habits.done} of={habits.due} />}
      </div>
      {week && <DaysChart days={habits.last_days} />}
      {habits.open_count === 0 && <p className="foot">{t.today.allHabitsDone}</p>}
    </>
  );
}

const PLOT_REM = 3.5;

/** Seven columns, one per day: how many habits were done, today's set apart. The sentence below the picture says the same in words. */
function DaysChart({ days }: { days: HabitsToday['last_days'] }) {
  const t = useT();
  const f = useFormat();
  const most = Math.max(...days.map((day) => day.due), 1);
  const style = { '--unit': `${(PLOT_REM * 16) / most}px`, '--plot': `${PLOT_REM}rem` } as CSSProperties;
  return (
    <figure className="m-0">
      <ol className="columns" style={style} aria-hidden="true">
        {days.map((day, index) => (
          <li key={day.date} className={index === days.length - 1 ? 'now' : undefined}>
            <span className="value" />
            <div className="stack">
              <i className={index === days.length - 1 ? undefined : 'quiet'} style={{ '--v': day.done } as CSSProperties} title={t.today.dayCount(f.weekday(day.date), day.done, day.due)} />
            </div>
            <span className="axis">{f.weekday(day.date)}</span>
          </li>
        ))}
      </ol>
      <figcaption className="sr-only">{t.today.habitsChart(days.map((day) => t.today.dayCount(f.weekday(day.date), day.done, day.due)))}</figcaption>
    </figure>
  );
}

/** A share as a picture: one segment per thing while they can be told apart, a bar beyond that. The number stands beside it as text. */
function Share({ done, of }: { done: number; of: number }) {
  if (of > 20) return <div className="level" aria-hidden="true"><i style={{ '--value': `${Math.round((done / of) * 100)}%` } as CSSProperties} /></div>;
  return (
    <div className="segments" aria-hidden="true">
      {Array.from({ length: of }, (_, index) => <i key={index} className={index < done ? 'on' : undefined} />)}
    </div>
  );
}

/** What is cooked next, the shopping list and what runs out. All meals of the day stand in the day. */
function Kitchen({ source, kitchen, day }: { source: TodaySource; kitchen: KitchenToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const empty = !kitchen.meals.length && !kitchen.shopping_count && !kitchen.expiring_count;
  if (empty) return <p className="foot">{t.today.nothingPlanned}</p>;
  const next = kitchen.meals.find((meal) => !meal.done);
  const moreShopping = kitchen.shopping_count - kitchen.shopping.length;
  return (
    <>
      <ul className="list">
        {next && (
          <Row source={source} path={next.path}>
            <span className="main">
              <span className="title">{next.title ?? t.today.mealKind(next.kind)}</span>
              <div className="meta">{joined([next.slot, next.kind === 'leftovers' && t.today.leftovers])}</div>
            </span>
          </Row>
        )}
        {kitchen.shopping_count > 0 && (
          <Row source={source} path={kitchen.shopping_path}>
            <span className="main">
              <span className="title">{t.today.shoppingList}</span>
              <div className="meta">{moreShopping > 0 ? t.today.listAndMore(kitchen.shopping, moreShopping) : kitchen.shopping.join(', ')}</div>
            </span>
            <span className="tail">{t.today.openCount(kitchen.shopping_count)}</span>
          </Row>
        )}
      </ul>
      {kitchen.expiring_count > 0 && (
        <p className="foot">
          {t.today.expiring(kitchen.expiring.map((item) => `${item.name} ${t.today.relativeDay(daysBetween(day, item.best_before), f.short(item.best_before))}`))}
        </p>
      )}
    </>
  );
}

/** How many chores are open today, and the week as segments. The chores themselves stand in the day. */
function Chores({ chores }: { chores: ChoresToday }) {
  const t = useT();
  const week = chores.week && chores.week.total > 0 ? chores.week : null;
  return (
    <>
      {chores.due_count === 0 ? (
        <p className="foot">{chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}</p>
      ) : (
        <p className="reading">
          <b className="figure">{chores.due_count}</b>
          <span>{t.today.openToday}{chores.overdue_count > 0 && t.today.overdueNote(chores.overdue_count)}</span>
        </p>
      )}
      {week && (
        <div>
          <p className="small subtle week-line">{t.today.weekDone(week.done, week.total)}</p>
          <Share done={week.done} of={week.total} />
        </div>
      )}
      {chores.due_count > 0 && chores.done > 0 && <p className="foot">{t.today.choresDone(chores.done)}</p>}
    </>
  );
}

/** The car today and tomorrow: reservations (the person's own marked), trips without end km, the own balance. */
function Car({ source, car, day }: { source: TodaySource; car: CarToday; day: string }) {
  const t = useT();
  const f = useFormat();
  // A time on a day other than today says which day: "morgen 07:30", "Mo 14.12. 18:00"
  const at = (local: string) => {
    const offset = daysBetween(day, local.slice(0, 10));
    const time = f.clock(local);
    if (offset === 0) return time;
    return `${offset === 1 ? t.today.relativeDay(1, '') : f.short(local)} ${time}`;
  };
  const span = (start: string, end: string) =>
    start.slice(0, 10) === end.slice(0, 10) ? `${at(start)}–${f.clock(end)}` : `${at(start)} – ${at(end)}`;
  const more = car.reservations_count - car.reservations.length;
  const empty = !car.reservations.length && !car.open_trips.length;
  return (
    <>
      {empty ? (
        <p className="foot">{t.today.noReservations}</p>
      ) : (
        <ul className="list">
          {car.open_trips.map((trip, index) => (
            <Row key={`t${index}`} source={source} path={trip.path}>
              <span className={trip.mine ? 'mark late' : 'mark'} />
              <span className="main">
                <span className="title">{t.today.tripOpen}</span>
                <div className="meta">
                  {[trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))].join(' · ')}
                </div>
              </span>
              <span className="tail">{t.today.since(f.short(trip.date))}</span>
            </Row>
          ))}
          {car.reservations.map((reservation, index) => (
            <Row key={`r${index}`} source={source} path={reservation.path}>
              <span className="mark" />
              <span className="main">
                <span className="title">{span(reservation.starts_at, reservation.ends_at)}</span>
                <div className="meta">{reservation.mine ? reservation.car : `${reservation.car} · ${reservation.name}`}</div>
              </span>
              {reservation.mine && <span className="badge info">{t.today.you}</span>}
            </Row>
          ))}
        </ul>
      )}
      {more > 0 && <p className="foot">{t.today.moreReservations(more)}</p>}
      {car.balance && <BalanceReading balance={car.balance} />}
    </>
  );
}

/** The own balance: the amount with its sign as the pane's number, and in words whether it is owed or due. */
function BalanceReading({ balance }: { balance: NonNullable<CarToday['balance']> }) {
  const t = useT();
  const f = useFormat();
  if (balance.cents === 0) return <p className="foot">{t.today.balance.even}</p>;
  const owes = balance.cents < 0;
  return (
    <p className="reading">
      <b className={owes ? 'figure minus' : 'figure plus'}>{owes ? '−' : '+'}{f.money(balance.cents, balance.currency)}</b>
      <span>{owes ? t.today.balance.pay : t.today.balance.get}</span>
    </p>
  );
}

/** What an app could not tell: no key yet, no answer, or no data for the overview at all. */
function Missing({ source, admin, onRetry }: { source: TodaySource; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const m = t.today.missing;
  switch (source.reason) {
    case 'no_data':
      return <p className="foot">{m.noData}</p>;
    case 'no_key':
    case 'unauthorized':
    case 'key_unreadable':
      return (
        <div className="state">
          <p><span className={source.reason === 'no_key' ? 'badge info' : 'badge warn'}>{m.badge[source.reason]}</span></p>
          <p>{source.key_holder === 'household' ? m.householdKeyText[source.reason](source.name) : m.keyText[source.reason](source.name)}</p>
          {source.key_holder === 'person' && <Link className="button small" to="/profile#keys">{m.toProfile}</Link>}
          {source.key_holder === 'household' && admin && <Link className="button small" to="/admin?tab=apps">{m.toAdmin}</Link>}
        </div>
      );
    case 'no_household_key':
    case 'no_group':
      return (
        <div className="state">
          <p><span className="badge info">{m.badge[source.reason]}</span></p>
          <p>{admin ? m.adminSetsUp(source.name) : m.askAdmin(source.name)}</p>
          {admin && <Link className="button small" to="/admin?tab=apps">{m.toAdmin}</Link>}
        </div>
      );
    default:
      return (
        <div className="state">
          <p><span className="badge warn">{m.badge[source.reason === 'invalid' ? 'invalid' : 'noAnswer']}</span></p>
          <p>{source.reason === 'invalid' ? m.invalid(source.name) : m.noAnswer(source.name)}</p>
          <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>
        </div>
      );
  }
}

