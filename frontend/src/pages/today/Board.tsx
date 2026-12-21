import type { CSSProperties, ReactNode } from 'react';
import type { CalendarEvent, Days, Today } from '../../lib/types';
import type { Format } from '../../lib/format';
import type { Messages } from '../../i18n';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { carNow } from '../../lib/car';
import { clockNow } from '../../lib/dates';
import { countsOf, countsToday, flagsOf, type DayCounts } from './entries';

const TICKS = 84;

/** The day as a dial of light: an arc per habit and chore, lit when it is done. The number says it in words. */
function Dial({ flags, day }: { flags: boolean[]; day: string }) {
  const t = useT();
  const f = useFormat();
  const done = flags.filter(Boolean).length;
  const each = TICKS / Math.max(flags.length, 1);
  return (
    <div className="ring" style={{ '--k': flags.length ? done / flags.length : 0 } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {Array.from({ length: TICKS }, (_, index) => {
          const arc = Math.floor(index / each + 1e-6);
          const inArc = index - Math.ceil(arc * each - 1e-6);
          // A gap between two arcs
          if (inArc === 0 && flags.length > 1) return null;
          const angle = (index / TICKS) * 2 * Math.PI - Math.PI / 2;
          const at = (radius: number) => [60 + Math.cos(angle) * radius, 60 + Math.sin(angle) * radius].map((value) => value.toFixed(2));
          const [[x1, y1], [x2, y2]] = [at(51.5), at(58)];
          return <line key={index} className={flags[arc] ? 'lit' : undefined} style={{ '--i': index, '--d': inArc } as CSSProperties} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </svg>
      {flags.length > 0 ? (
        // A new number is a new element: it comes in with a small jump
        <p><strong key={done}>{done}</strong> <small>{t.today.ofTotal(flags.length)}<span className="sr-only"> {t.days.done}</span></small></p>
      ) : (
        <p aria-hidden="true"><strong>{Number(day.slice(8))}</strong> <small>{f.weekday(day)}</small></p>
      )}
    </div>
  );
}

export function TodayBoard({ day, name }: { day: Today; name: string }) {
  const t = useT();
  const f = useFormat();
  const counts = countsToday(day);
  const flags = flagsOf(counts, day);
  const all = flags.length > 0 && flags.every(Boolean);
  return (
    <section className="board">
      <Dial flags={flags} day={day.date} />
      <div className="say">
        <p className="sr-only">{f.long(day.date)}</p>
        <h1 data-title={t.today.title}>{all ? t.today.allDone(name) : t.today.greeting(new Date().getHours(), name)}</h1>
        <p className="sum">{summary(day, t, f)}</p>
      </div>
    </section>
  );
}

/** Another day: what was done, or what is coming. */
export function OtherBoard({ day, today, days }: { day: string; today: string; days: Days | undefined }) {
  const t = useT();
  const f = useFormat();
  const counts = countsOf(days, day);
  return (
    <section className="board">
      <Dial flags={flagsOf(counts)} day={day} />
      <div className="say">
        <h1>{f.long(day)}</h1>
        <p className="sum">{days ? otherSummary(counts, day < today, t) : t.common.loading}</p>
      </div>
    </section>
  );
}

function otherSummary({ habits, chores }: DayCounts, past: boolean, t: Messages): string {
  const of = ({ done, due }: { done: number; due: number }, word: (n: number) => string) => (due > 0 ? `${t.week.of(done, due)} ${word(due)}` : null);
  if (past) {
    const parts = [of(habits, t.today.habitsWord), of(chores, t.today.choresWord)].filter(Boolean);
    return parts.length ? t.today.wasDone(parts.join(` ${t.today.and} `)) : t.today.nothingCounted;
  }
  return chores.due > 0 ? t.today.willBeDue(`${chores.due} ${t.today.choresWord(chores.due)}`) : t.today.nothingDue;
}

/** "Still open today: 3 chores, one of them overdue, and 2 habits. At 15:00: dentist. Golf is out with Emma." */
function summary(day: Today, t: Messages, f: Format): ReactNode {
  const parts: ReactNode[] = [];
  const car: string[] = [];
  let quiet = 0;
  let event: CalendarEvent | null = null;
  const now = clockNow();
  for (const source of day.sources) {
    // Why a calendar cannot be read stands on its tile
    if (source.status === 'error' && source.kind !== 'calendar') quiet += 1;
    for (const found of source.calendar?.events ?? []) {
      if (found.starts_at?.slice(0, 10) !== day.date || found.starts_at.slice(11, 16) < now) continue;
      if (!event || found.starts_at < event.starts_at!) event = found;
    }
    if (source.chores && source.chores.due_count > 0) {
      const { due_count: count, overdue_count: overdue } = source.chores;
      parts.push(<span key={`c${source.id}`}><b>{count}</b> {t.today.choresWord(count)}{overdue > 0 && t.today.overdueNote(overdue)}</span>);
    }
    if (source.habits && source.habits.open_count > 0) {
      parts.push(<span key={`h${source.id}`}><b>{source.habits.open_count}</b> {t.today.habitsWord(source.habits.open_count)}</span>);
    }
    if (source.car) {
      const { out, running, later } = carNow(source.car, `${day.date}T${now}`);
      if (out.some((trip) => trip.mine)) car.push(t.today.myTripOpen);
      for (const trip of out) if (!trip.mine) car.push(t.today.carOut(trip.car, trip.name));
      const yours = running.find((r) => r.mine);
      const next = later.find((r) => r.mine);
      if (yours) car.push(t.today.myCarNow(yours.ends_at.slice(0, 10) === day.date ? f.clock(yours.ends_at) : `${f.short(yours.ends_at)} ${f.clock(yours.ends_at)}`));
      else if (next) car.push(t.today.myCarToday(f.clock(next.starts_at)));
    }
  }
  const sentences: ReactNode[] = [];
  if (parts.length) sentences.push(<span key="open">{t.today.stillOpen} {join(parts, t.today.and)}.</span>);
  if (event) sentences.push(<span key="event"> {t.today.nextEvent(f.clock(event.starts_at!))} <b>{event.title ?? t.today.untitled}</b>.</span>);
  if (car.length) sentences.push(<span key="car"> {car.join(' ')}</span>);
  if (quiet) sentences.push(<span key="quiet"> {t.today.quietApps(quiet)}</span>);
  if (!sentences.length) return t.today.nothingOpen;
  return sentences;
}

function join(parts: ReactNode[], and: string): ReactNode[] {
  return parts.flatMap((part, index) => {
    if (index === 0) return [part];
    return [index === parts.length - 1 ? ` ${and} ` : ', ', part];
  });
}
