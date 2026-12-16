import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { HabitsToday, KitchenToday, Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { CheckIcon, ChevronRightIcon } from '../components/Icons';
import { daysBetween } from '../lib/dates';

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
      <p className="sum">{summary(day, t)}</p>
    </section>
  );
}

/** "Still open today: 2 habits and 7 things to buy. Next up: goulash." */
function summary(day: Today, t: Messages): ReactNode {
  const parts: ReactNode[] = [];
  let next: string | null = null;
  let quiet = 0;
  for (const source of day.sources) {
    if (source.status === 'error') quiet += 1;
    if (source.habits && source.habits.open_count > 0) {
      parts.push(<span key={`h${source.id}`}><b>{source.habits.open_count}</b> {t.today.habitsWord(source.habits.open_count)}</span>);
    }
    if (source.kitchen) {
      if (source.kitchen.shopping_count > 0) {
        parts.push(<span key={`s${source.id}`}><b>{source.kitchen.shopping_count}</b> {t.today.shoppingWord(source.kitchen.shopping_count)}</span>);
      }
      next ??= source.kitchen.meals.find((meal) => !meal.done && meal.title)?.title ?? null;
    }
  }
  const sentences: ReactNode[] = [];
  if (parts.length) {
    sentences.push(<span key="open">{t.today.stillOpen} {join(parts, t.today.and)}.</span>);
  }
  if (next) sentences.push(<span key="next"> {t.today.nextMeal} <b>{next}</b>.</span>);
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
  const count = source.habits ? t.today.habitsCount(source.habits.done, source.habits.due) : null;
  return (
    <section className="card source" aria-label={title}>
      <a className="source-head" href={source.public_url}>
        <AppMark kind={source.kind} />
        <h2>{title}</h2>
        {count && <span className="count">{count}</span>}
        <ChevronRightIcon />
        <span className="sr-only">{t.nav.openApp(source.name)}</span>
      </a>
      {source.habits && <Habits habits={source.habits} />}
      {source.kitchen && <Kitchen kitchen={source.kitchen} day={day} />}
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

