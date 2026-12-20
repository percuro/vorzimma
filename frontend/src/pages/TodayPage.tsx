import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CarToday, ChoresToday, HabitsToday, KitchenToday, Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useToday } from '../hooks/useToday';
import { useFormat } from '../hooks/useFormat';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { CheckIcon, ChevronRightIcon } from '../components/Icons';
import type { Format } from '../lib/format';
import { daysBetween } from '../lib/dates';
import { appHref } from '../lib/openApp';

/**
 * The household's day as panes: the board with today in a sentence, then one pane per app, each
 * with its number first. Read only; the head of a pane opens the app, a row the entry itself
 * where the app has a page for it.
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
  return (
    <>
      <div className="mosaic">
        <Board day={day} name={me.display_name} />
        {day.sources.map((source) => (
          <SourcePane key={source.id} source={source} day={day.date} admin={me.role === 'admin'} onRetry={retry} />
        ))}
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
  for (const source of day.sources) {
    if (source.status === 'error') quiet += 1;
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
  if (car) sentences.push(<span key="car"> {car}</span>);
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

export function NoApps({ admin }: { admin: boolean }) {
  const t = useT();
  return (
    <div className="empty">
      <p>{t.today.noApps}</p>
      {admin ? <Link className="button" to="/admin?tab=apps">{t.today.addApps}</Link> : <p className="subtle">{t.today.noAppsAskAdmin}</p>}
    </div>
  );
}

const TITLES = { kochma: 'kitchen', pomale: 'habits', machma: 'chores', fahrma: 'car' } as const;

/** One app: the head opens it, below what it says about today, or why it says nothing. */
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
      {source.chores && <Chores source={source} chores={source.chores} />}
      {source.car && <Car source={source} car={source.car} day={day} />}
      {source.status !== 'ok' && <Missing source={source} admin={admin} onRetry={onRetry} />}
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

function Habits({ habits }: { habits: HabitsToday }) {
  const t = useT();
  if (habits.due === 0) return <p className="foot">{t.today.noHabitsDue}</p>;
  const more = habits.open_count - habits.open.length;
  return (
    <>
      <div>
        <p className="reading"><b className="figure">{habits.done}</b><span>{t.today.ofDueToday(habits.due)}</span></p>
        <Share done={habits.done} of={habits.due} />
      </div>
      {habits.open_count === 0 ? (
        <p className="foot">{t.today.allHabitsDone}</p>
      ) : (
        <ul className="list">
          {habits.open.map((habit, index) => (
            <li key={index} className="row">
              <span className="mark" />
              <span className="main"><span className="title">{habit.name}</span></span>
              {habit.progress && <span className="tail">{habit.progress}</span>}
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="foot">{t.today.more(more)}</p>}
    </>
  );
}

/** A share as a picture: one segment per thing while they can be told apart, a bar beyond that. The number stands beside it as text. */
function Share({ done, of }: { done: number; of: number }) {
  if (of > 12) return <div className="level" aria-hidden="true"><i style={{ '--value': `${Math.round((done / of) * 100)}%` } as CSSProperties} /></div>;
  return (
    <div className="segments" aria-hidden="true">
      {Array.from({ length: of }, (_, index) => <i key={index} className={index < done ? 'on' : undefined} />)}
    </div>
  );
}

function Kitchen({ source, kitchen, day }: { source: TodaySource; kitchen: KitchenToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const empty = !kitchen.meals.length && !kitchen.shopping_count && !kitchen.expiring_count;
  if (empty) return <p className="foot">{t.today.nothingPlanned}</p>;
  const moreShopping = kitchen.shopping_count - kitchen.shopping.length;
  return (
    <>
      <ul className="list">
        {kitchen.meals.map((meal, index) => (
          <Row key={index} source={source} path={meal.path} className={meal.done ? 'row done' : 'row'}>
            <span className={meal.done ? 'mark done' : 'mark'}>{meal.done && <CheckIcon />}</span>
            <span className="main">
              <span className="title">{meal.title ?? t.today.mealKind(meal.kind)}</span>
              <div className="meta">
                {[meal.slot, meal.kind === 'leftovers' && t.today.leftovers].filter(Boolean).join(' · ')}
                {meal.done && <span className="sr-only"> · {t.today.eaten}</span>}
              </div>
            </span>
          </Row>
        ))}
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

/** What is due today or overdue, the oldest first, and whose turn it is. */
function Chores({ source, chores }: { source: TodaySource; chores: ChoresToday }) {
  const t = useT();
  if (chores.due_count === 0) return <p className="foot">{chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}</p>;
  const more = chores.due_count - chores.due.length;
  return (
    <>
      <p className="reading">
        <b className="figure">{chores.due_count}</b>
        <span>{t.today.openToday}{chores.overdue_count > 0 && t.today.overdueNote(chores.overdue_count)}</span>
      </p>
      <ul className="list">
        {chores.due.map((task, index) => (
          <Row key={index} source={source} path={task.path}>
            <span className={task.overdue_days > 0 ? 'mark late' : 'mark'} />
            <span className="main">
              <span className="title">{task.title}</span>
              <div className="meta">{[task.list, task.turn_name && t.today.turn(task.turn_name)].filter(Boolean).join(' · ')}</div>
            </span>
            {task.overdue_days > 0 ? (
              <span className="tail overdue">
                <span className="sr-only">{t.today.overdueLabel}, </span>
                {t.today.overdue(task.overdue_days)}
              </span>
            ) : (
              <span className="tail">{t.today.dueToday}</span>
            )}
          </Row>
        ))}
      </ul>
      {(more > 0 || chores.done > 0) && (
        <p className="foot">{[more > 0 && t.today.more(more), chores.done > 0 && t.today.choresDone(chores.done)].filter(Boolean).join(' · ')}</p>
      )}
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

