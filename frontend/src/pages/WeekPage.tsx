import { Fragment } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Days } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useDays } from '../hooks/useDays';
import { useFormat } from '../hooks/useFormat';
import { useSwipe } from '../hooks/useSwipe';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { DaysMissing } from '../components/DaysMissing';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/Icons';
import { addDays, mondayOf, validDay, weekNumber } from '../lib/dates';
import { dayItems, type DayItem } from '../lib/dayItems';
import { appHref } from '../lib/openApp';
import { NoApps } from '../components/NoApps';

/** Monday to Sunday: what the apps and calendars say about each day, and the week in numbers. The
 * week stands in the address (?from=<a day of it>), so going back in the browser goes back a week. */
export function WeekPage() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const [params, setParams] = useSearchParams();
  const start = mondayOf(validDay(params.get('from')) ?? me.today);
  const end = addDays(start, 6);
  const { days, retry } = useDays(start, end);
  const waiting = queryState([days], days.data !== undefined);
  const today = days.data?.date ?? me.today;
  const go = (monday: string) => setParams(monday === mondayOf(today) ? {} : { from: monday });
  const before = addDays(start, -7);
  const after = addDays(start, 7);
  const { ref, glide } = useSwipe<HTMLDivElement>((direction) => () => go(direction > 0 ? after : before));
  return (
    <>
      <div className="page-head">
        <h1>{t.week.title}</h1>
        <p className="subtle" role="status">
          {f.range(start, end)}{start.slice(0, 4) !== today.slice(0, 4) && ` ${end.slice(0, 4)}`} · {t.week.number(weekNumber(start))}
        </p>
      </div>
      <div className="button-row period">
        <button type="button" className="button small" aria-label={t.week.before(weekNumber(before))} onClick={() => glide(-1, () => go(before))}>
          <ChevronLeftIcon />{t.week.number(weekNumber(before))}
        </button>
        {start !== mondayOf(today) && <button type="button" className="button small" onClick={() => glide(start < today ? 1 : -1, () => go(mondayOf(today)))}>{t.week.current}</button>}
        <button type="button" className="button small" aria-label={t.week.after(weekNumber(after))} onClick={() => glide(1, () => go(after))}>
          {t.week.number(weekNumber(after))}<ChevronRightIcon />
        </button>
      </div>
      <div className="leaf" ref={ref}>{waiting ?? (days.data!.sources.length === 0
        ? <NoApps admin={me.role === 'admin'} />
        : (
          <>
            <Strip days={days.data!} />
            <Stats days={days.data!} />
            <DaysMissing sources={days.data!.sources} onRetry={retry} />
          </>
        ))}</div>
    </>
  );
}

function Strip({ days }: { days: Days }) {
  const t = useT();
  const f = useFormat();
  const items = dayItems(days, t, f);
  return (
    <ol className="weekstrip stacked">
      {Array.from({ length: 7 }, (_, index) => addDays(days.start, index)).map((day) => (
        <li key={day} className={day === days.date ? 'now' : undefined} aria-current={day === days.date ? 'date' : undefined}>
          <h3>
            <span className="sr-only">{f.long(day)}</span>
            <b aria-hidden="true">{f.weekday(day)}</b> <span aria-hidden="true">{Number(day.slice(8))}</span>
          </h3>
          {items.filter((item) => item.day === day).map((item) => <Entry key={item.key} item={item} past={day < days.date} />)}
        </li>
      ))}
    </ol>
  );
}

/** One line in a day: the app's icon, what it is, and the state in words. A link where the app has a page for it. */
function Entry({ item, past }: { item: DayItem; past: boolean }) {
  const t = useT();
  const className = item.done || past ? 'entry done' : 'entry';
  const content = (
    <>
      <AppMark kind={item.source.kind} className="app-mark small" />
      <span>
        {item.line}
        <span className="sr-only"> ({item.source.name}{item.done && `, ${t.days.done}`})</span>
        {item.overdue && <Fragment> <span className="badge warn">{t.days.overdue}</span></Fragment>}
      </span>
    </>
  );
  if (!item.path) return <p className={className}>{content}</p>;
  return <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a>;
}

/** The week in numbers, one tile per kind of app that has something to count. */
function stats(days: Days, t: Messages): [string, string][] {
  const found: [string, string][] = [];
  const over = days.end < days.date;
  const ahead = days.start > days.date;
  for (const source of days.sources) {
    if (source.status !== 'ok') continue;
    if (source.kind === 'machma') {
      const done = source.tasks.filter((task) => task.done).length;
      // What repeats counts once, with its next date, as machma counts its week
      const open = source.tasks.filter((task) => !task.done && !task.expected).length;
      if (over && done > 0) found.push([t.today.cardTitle.chores, t.week.doneCount(done)]);
      else if (ahead && open > 0) found.push([t.today.cardTitle.chores, t.week.dueCount(open)]);
      else if (!over && !ahead && done + open > 0) found.push([t.today.cardTitle.chores, t.week.of(done, done + open)]);
    }
    if (source.kind === 'pomale' && !ahead) {
      const due = source.habits.reduce((sum, day) => sum + day.due, 0);
      const done = source.habits.reduce((sum, day) => sum + day.done, 0);
      if (due > 0) found.push([t.today.cardTitle.habits, t.week.of(done, due)]);
    }
    const trained = source.sessions.filter((session) => session.done).reduce((minutes, session) => minutes + session.minutes, 0);
    if (trained > 0) found.push([t.today.cardTitle.training, t.training.time(trained)]);
    if (source.trips !== null && !ahead) found.push([t.today.cardTitle.car, t.week.trips(source.trips)]);
  }
  return found;
}

function Stats({ days }: { days: Days }) {
  const t = useT();
  const found = stats(days, t);
  if (found.length === 0) return null;
  return (
    <dl className="stats">
      {found.map(([label, value], index) => (
        <div key={index} className="stat"><dt className="label">{label}</dt><dd className="value">{value}</dd></div>
      ))}
    </dl>
  );
}
