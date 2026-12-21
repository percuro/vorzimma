import type { TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useToday } from '../hooks/useToday';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { ChevronRightIcon } from '../components/Icons';
import type { Format } from '../lib/format';
import { appHref } from '../lib/openApp';
import { NoApps } from './TodayPage';

/** What an app says about today, in one line under its name. */
function line(source: TodaySource, day: string, t: Messages, f: Format): string {
  if (source.status !== 'ok') {
    if (source.reason === 'no_data' || source.reason === null) return '';
    const badge = t.today.missing.badge;
    return source.reason in badge ? badge[source.reason as keyof typeof badge] : badge.noAnswer;
  }
  const parts: string[] = [];
  if (source.chores) {
    const { due_count: count, overdue_count: overdue, done } = source.chores;
    if (count > 0) parts.push(`${t.launcher.open(count)}${overdue > 0 ? t.today.overdueNote(overdue) : ''}`);
    else parts.push(done > 0 ? t.today.allChoresDone : t.today.noChoresDue);
  }
  if (source.habits) parts.push(source.habits.due > 0 ? t.launcher.habits(source.habits.done, source.habits.due) : t.today.noHabitsDue);
  if (source.kitchen) {
    const next = source.kitchen.meals.find((meal) => !meal.done && meal.title)?.title;
    if (next) parts.push(t.launcher.meal(next));
    const count = source.kitchen.shopping_count;
    if (count > 0) parts.push(`${count} ${t.today.shoppingWord(count)}`);
    if (!parts.length) parts.push(t.today.nothingPlanned);
  }
  if (source.car) {
    const today = source.car.reservations.filter((r) => r.starts_at.slice(0, 10) === day);
    const mine = today.find((r) => r.mine);
    if (source.car.open_trips.some((trip) => trip.mine)) parts.push(t.today.tripOpen);
    if (mine) parts.push(t.launcher.reservedFrom(f.clock(mine.starts_at)));
    else parts.push(today.length > 0 ? t.launcher.reservations(today.length) : t.launcher.carFree);
  }
  return parts.join(' · ');
}

/** The household's apps, each with its icon, its name and its day in a line. A row opens the app. */
export function AppsPage() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const { today } = useToday();
  const waiting = queryState([today], today.data !== undefined);
  const head = <div className="page-head"><h1>{t.launcher.title}</h1></div>;
  if (waiting) return <>{head}{waiting}</>;
  const day = today.data!;
  // A calendar is no app: nothing to open
  const apps = day.sources.filter((source) => source.kind !== 'calendar');
  if (apps.length === 0) return <>{head}<NoApps admin={me.role === 'admin'} /></>;
  return (
    <>
      {head}
      <nav aria-label={t.nav.apps}>
        <ul className="list card launcher">
          {apps.map((source) => {
            const meta = line(source, day.date, t, f);
            return (
              <li key={source.id}>
                <a className="row" href={appHref(source.open_url)} title={t.nav.openApp(source.name)}>
                  <AppMark kind={source.kind} />
                  <span className="main">
                    <span className="title">{source.name}</span>
                    {meta && <div className="meta">{meta}</div>}
                  </span>
                  <ChevronRightIcon />
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <p className="subtle small mt-1">{t.launcher.hint}</p>
    </>
  );
}
