import { useState } from 'react';
import type { Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useToday } from '../hooks/useToday';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { ChevronRightIcon } from '../components/Icons';
import type { Format } from '../lib/format';
import { sessionMeta, sessionTitle } from '../lib/dayItems';
import { moreChores } from '../lib/tick';
import { appHref } from '../lib/openApp';
import { NoApps } from '../components/NoApps';

interface Item {
  key: string;
  source: TodaySource;
  /** Due before today: its own group, at the top */
  overdue: boolean;
  /** Needs this person: the mark in the warning colour */
  urgent: boolean;
  title: string;
  meta: string;
  /** The entry's own page in the app; null: the page of the app's pane */
  path: string | null;
}

type Part = string | false | null | undefined;

/** Everything the apps call open today, in the order of the apps. Long lists end with "and n more in <app>". */
function openItems(day: Today, t: Messages, f: Format): Item[] {
  const items: Item[] = [];
  for (const source of day.sources) {
    const add = (title: string, parts: Part[] = [], path: string | null = null, overdue = false, urgent = overdue) =>
      items.push({ key: `${source.id}-${items.length}`, source, overdue, urgent, title, meta: parts.filter(Boolean).join(' · '), path });
    if (source.chores) {
      for (const task of source.chores.due.filter((entry) => !entry.done)) {
        const late = task.overdue_days > 0;
        add(task.title, [task.list, task.turn_name && t.today.turn(task.turn_name), late && t.today.overdue(task.overdue_days)], task.path, late);
      }
      const more = moreChores(source.chores);
      if (more > 0) add(t.tasks.moreIn(more, source.name));
    }
    if (source.habits) {
      for (const habit of source.habits.open) add(habit.name, [habit.progress]);
      const more = source.habits.open_count - source.habits.open.length;
      if (more > 0) add(t.tasks.moreIn(more, source.name));
    }
    if (source.training) {
      for (const session of source.training.sessions) if (!session.done) add(sessionTitle(session, t), [sessionMeta(session, t, f)], session.path);
    }
    if (source.car) {
      for (const trip of source.car.open_trips) {
        add(t.today.tripOpen, [trip.car, trip.mine ? t.today.you : trip.name, t.today.since(f.short(trip.date))], trip.path, false, trip.mine);
      }
    }
    if (source.kitchen && source.kitchen.shopping_count > 0) {
      const count = source.kitchen.shopping_count;
      add(t.tasks.shopping, [`${count} ${t.today.shoppingWord(count)}`], source.kitchen.shopping_path);
    }
  }
  return items;
}

/** Everything open in all apps on one page. Read only: a row opens its entry in the app (or the app's page), where it is ticked off. */
export function TasksPage() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const { today } = useToday();
  const [only, setOnly] = useState<number | null>(null);
  const waiting = queryState([today], today.data !== undefined);
  const head = (
    <div className="page-head">
      <h1>{t.tasks.title}</h1>
      <p className="subtle">{t.tasks.intro}</p>
    </div>
  );
  if (waiting) return <>{head}{waiting}</>;
  const day = today.data!;
  if (day.sources.every((source) => source.kind === 'calendar')) return <>{head}<NoApps admin={me.role === 'admin'} /></>;

  const all = openItems(day, t, f);
  const withItems = day.sources.filter((source) => all.some((item) => item.source.id === source.id));
  // A filter whose app has nothing open any more (after a refresh) shows everything again
  const chosen = withItems.some((source) => source.id === only) ? only : null;
  const shown = chosen === null ? all : all.filter((item) => item.source.id === chosen);
  const overdue = shown.filter((item) => item.overdue);
  const rest = shown.filter((item) => !item.overdue);
  const unread = day.sources.filter((source) => source.kind !== 'calendar' && source.status !== 'ok' && source.reason !== 'no_data').map((source) => source.name);

  return (
    <>
      {head}
      {withItems.length > 1 && (
        <div className="chips filters" role="group" aria-label={t.tasks.filter}>
          <button type="button" className="chip" aria-pressed={chosen === null} onClick={() => setOnly(null)}>{t.tasks.all}</button>
          {withItems.map((source) => (
            <button key={source.id} type="button" className="chip" aria-pressed={chosen === source.id} onClick={() => setOnly(source.id)}>
              <AppMark kind={source.kind} className="app-mark small" />
              {source.name}
            </button>
          ))}
        </div>
      )}
      {all.length === 0 && <p className="empty">{t.tasks.nothingOpen}</p>}
      <Group title={t.tasks.late} items={overdue} />
      <Group title={t.tasks.today} items={rest} />
      {unread.length > 0 && <p className="subtle small mt-1">{t.tasks.unread(unread)}</p>}
    </>
  );
}

function Group({ title, items }: { title: string; items: Item[] }) {
  const t = useT();
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="label">{title}</h2>
      <ul className="list card">
        {items.map((item) => (
          <li key={item.key}>
            <a className="row" href={appHref(item.source.open_url, item.path)}>
              <span className={item.urgent ? 'mark late' : 'mark'} />
              <span className="main">
                <span className="title">{item.title}</span>
                {item.meta && <div className="meta">{item.meta}</div>}
                <span className="sr-only">{t.nav.openApp(item.source.name)}</span>
              </span>
              <AppMark kind={item.source.kind} className="app-mark small" />
              <ChevronRightIcon />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
