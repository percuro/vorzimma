import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { CarToday, ChoresToday, HabitsToday, KitchenToday, Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { CheckIcon, ChevronRightIcon } from '../components/Icons';
import type { Format } from '../lib/format';
import { daysBetween } from '../lib/dates';
import { appHref } from '../lib/openApp';

const TODAY_KEY = ['today'] as const;

/** The household's day: the board with today in a sentence, then one card per app. Read only. */
export function TodayPage() {
  const t = useT();
  const me = useSession();
  const queryClient = useQueryClient();
  // Ask the apps again, not the server's copy of their last answer
  const again = useMutation({
    mutationFn: () => apiFetch<Today>('/v1/today?refresh=true'),
    onSuccess: (fresh) => queryClient.setQueryData(TODAY_KEY, fresh),
  });
  const today = useQuery({
    queryKey: TODAY_KEY,
    queryFn: () => apiFetch<Today>('/v1/today'),
    // The server keeps the apps' answers a minute; reading more often brings nothing new
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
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
      <Board day={day} name={me.display_name} />
      {day.sources.length === 0 ? (
        <NoApps admin={me.role === 'admin'} />
      ) : (
        <div className="sources">
          {day.sources.map((source) => (
            <SourceCard key={source.id} source={source} day={day.date} admin={me.role === 'admin'} onRetry={() => again.mutate()} />
          ))}
        </div>
      )}
    </>
  );
}

/** The one highlighted card: the day, a greeting and what is open, in one sentence. */
function Board({ day, name }: { day: Today; name: string }) {
  const t = useT();
  const f = useFormat();
  return (
    <section className="card feature board">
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

function NoApps({ admin }: { admin: boolean }) {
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
function SourceCard({ source, day, admin, onRetry }: { source: TodaySource; day: string; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const title = t.today.cardTitle[TITLES[source.kind]];
  let count: string | null = null;
  if (source.habits) count = t.today.habitsCount(source.habits.done, source.habits.due);
  if (source.chores && source.chores.due_count > 0) count = t.today.choresCount(source.chores.due_count);
  return (
    <section className="card source" aria-label={title}>
      <a className="source-head" href={appHref(source.open_url)}>
        <AppMark kind={source.kind} />
        <h2>{title}</h2>
        {count && <span className="count">{count}</span>}
        <ChevronRightIcon />
        <span className="sr-only">{t.nav.openApp(source.name)}</span>
      </a>
      {source.habits && <Habits habits={source.habits} />}
      {source.kitchen && <Kitchen kitchen={source.kitchen} day={day} />}
      {source.chores && <Chores chores={source.chores} />}
      {source.car && <Car car={source.car} day={day} />}
      {source.status !== 'ok' && <Missing source={source} admin={admin} onRetry={onRetry} />}
    </section>
  );
}

function Habits({ habits }: { habits: HabitsToday }) {
  const t = useT();
  if (habits.due === 0) return <p className="foot plain">{t.today.noHabitsDue}</p>;
  if (habits.open_count === 0) return <p className="foot plain">{t.today.allHabitsDone}</p>;
  const more = habits.open_count - habits.open.length;
  return (
    <>
      <ul className="list">
        {habits.open.map((habit, index) => (
          <li key={index} className="row">
            <span className="mark" />
            <span className="main"><span className="title">{habit.name}</span></span>
            {habit.progress && <span className="amount">{habit.progress}</span>}
          </li>
        ))}
      </ul>
      {more > 0 && <p className="foot">{t.today.more(more)}</p>}
    </>
  );
}

function Kitchen({ kitchen, day }: { kitchen: KitchenToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const empty = !kitchen.meals.length && !kitchen.shopping_count && !kitchen.expiring_count;
  if (empty) return <p className="foot plain">{t.today.nothingPlanned}</p>;
  const moreShopping = kitchen.shopping_count - kitchen.shopping.length;
  return (
    <>
      <ul className="list">
        {kitchen.meals.map((meal, index) => (
          <li key={index} className={meal.done ? 'row done' : 'row'}>
            <span className={meal.done ? 'mark done' : 'mark'}>{meal.done && <CheckIcon />}</span>
            <span className="main">
              <span className="title">{meal.title ?? t.today.mealKind(meal.kind)}</span>
              <div className="meta">
                {[meal.slot, meal.kind === 'leftovers' && t.today.leftovers].filter(Boolean).join(' · ')}
                {meal.done && <span className="sr-only"> · {t.today.eaten}</span>}
              </div>
            </span>
          </li>
        ))}
        {kitchen.shopping_count > 0 && (
          <li className="row">
            <span className="main">
              <span className="title">{t.today.shoppingList}</span>
              <div className="meta">{moreShopping > 0 ? t.today.listAndMore(kitchen.shopping, moreShopping) : kitchen.shopping.join(', ')}</div>
            </span>
            <span className="amount">{t.today.openCount(kitchen.shopping_count)}</span>
          </li>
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
function Chores({ chores }: { chores: ChoresToday }) {
  const t = useT();
  if (chores.due_count === 0) return <p className="foot plain">{chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}</p>;
  const more = chores.due_count - chores.due.length;
  return (
    <>
      <ul className="list">
        {chores.due.map((task, index) => (
          <li key={index} className="row">
            <span className={task.overdue_days > 0 ? 'mark late' : 'mark'} />
            <span className="main">
              <span className="title">{task.title}</span>
              <div className="meta">{[task.list, task.turn_name && t.today.turn(task.turn_name)].filter(Boolean).join(' · ')}</div>
            </span>
            {task.overdue_days > 0 ? (
              <span className="amount overdue">
                <span className="sr-only">{t.today.overdueLabel}, </span>
                {t.today.overdue(task.overdue_days)}
              </span>
            ) : (
              <span className="amount">{t.today.dueToday}</span>
            )}
          </li>
        ))}
      </ul>
      {(more > 0 || chores.done > 0) && (
        <p className="foot">{[more > 0 && t.today.more(more), chores.done > 0 && t.today.choresDone(chores.done)].filter(Boolean).join(' · ')}</p>
      )}
    </>
  );
}

/** The car today and tomorrow: reservations (the person's own marked), trips without end km, the own balance. */
function Car({ car, day }: { car: CarToday; day: string }) {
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
        <p className="foot plain">{t.today.noReservations}</p>
      ) : (
        <ul className="list">
          {car.open_trips.map((trip, index) => (
            <li key={`t${index}`} className="row">
              <span className={trip.mine ? 'mark late' : 'mark'} />
              <span className="main">
                <span className="title">{t.today.tripOpen}</span>
                <div className="meta">
                  {[trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))].join(' · ')}
                </div>
              </span>
              <span className="amount">{t.today.since(f.short(trip.date))}</span>
            </li>
          ))}
          {car.reservations.map((reservation, index) => (
            <li key={`r${index}`} className="row">
              <span className="mark" />
              <span className="main">
                <span className="title">{span(reservation.starts_at, reservation.ends_at)}</span>
                <div className="meta">{reservation.mine ? reservation.car : `${reservation.car} · ${reservation.name}`}</div>
              </span>
              {reservation.mine && <span className="badge info">{t.today.you}</span>}
            </li>
          ))}
        </ul>
      )}
      {more > 0 && <p className="foot">{t.today.moreReservations(more)}</p>}
      {car.balance && <p className="foot">{balanceText(car.balance, t, f)}</p>}
    </>
  );
}

function balanceText(balance: NonNullable<CarToday['balance']>, t: Messages, f: Format): string {
  const amount = f.money(balance.cents, balance.currency);
  if (balance.cents < 0) return t.today.balance.pay(amount);
  if (balance.cents > 0) return t.today.balance.get(amount);
  return t.today.balance.even;
}

/** What an app could not tell: no key yet, no answer, or no data for the overview at all. */
function Missing({ source, admin, onRetry }: { source: TodaySource; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const m = t.today.missing;
  switch (source.reason) {
    case 'no_data':
      return <p className="foot plain">{m.noData}</p>;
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

