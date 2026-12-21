import { useSearchParams } from 'react-router-dom';
import { useSession } from '../hooks/useSession';
import { useDays } from '../hooks/useDays';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { DaysMissing } from '../components/DaysMissing';
import { ChevronLeftIcon, ChevronRightIcon } from '../components/Icons';
import { addDays, daysBetween, monthStart, validDay, weekdayIndex } from '../lib/dates';
import { comingUp, dayItems, type DayItem } from '../lib/dayItems';
import { appHref } from '../lib/openApp';
import { NoApps } from '../components/NoApps';

const MAX_DOTS = 3;
// How far "Coming up" looks, and how much it shows
const AHEAD_DAYS = 60;
const MAX_AHEAD = 8;

/** A month at a glance, one of its days in full, and what is coming up. The day stands in the
 * address (?day=), so a link leads to it. */
export function PlannerPage() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const [params, setParams] = useSearchParams();
  const chosen = validDay(params.get('day')) ?? me.today;
  const first = monthStart(chosen);
  const last = addDays(monthStart(chosen, 1), -1);
  const month = useDays(first, last);
  const ahead = useDays(addDays(me.today, 1), addDays(me.today, AHEAD_DAYS));
  // Choosing days leaves no trail in the browser's history: back leaves the planner
  const choose = (day: string) => setParams(day === me.today ? {} : { day }, { replace: true });
  // Another month opens on today when it is in it, else on its first day
  const turn = (months: number) => {
    const start = monthStart(chosen, months);
    choose(monthStart(me.today) === start ? me.today : start);
  };
  const waiting = queryState([month.days], month.days.data !== undefined);
  const head = <div className="page-head"><h1>{t.planner.title}</h1></div>;
  if (month.days.data?.sources.length === 0) return <>{head}<NoApps admin={me.role === 'admin'} /></>;
  const items = month.days.data ? dayItems(month.days.data, t, f) : [];
  const onDay = (day: string) => items.filter((item) => item.day === day);
  const soon = ahead.days.data ? comingUp(dayItems(ahead.days.data, t, f), MAX_AHEAD) : [];
  return (
    <>
      {head}
      <div className="mosaic">
        <section className="card pane wide" aria-labelledby="month-title">
          <div className="month-head">
            <h2 id="month-title" aria-live="polite">{f.month(first)}</h2>
            <button type="button" className="icon-button" aria-label={t.planner.before} onClick={() => turn(-1)}><ChevronLeftIcon /></button>
            <button type="button" className="icon-button" aria-label={t.planner.after} onClick={() => turn(1)}><ChevronRightIcon /></button>
          </div>
          <div className="month">
            {Array.from({ length: 7 }, (_, index) => <span key={`w${index}`} className="wd" aria-hidden="true">{f.weekday(addDays('2026-12-14', index))}</span>)}
            {Array.from({ length: weekdayIndex(first) }, (_, index) => <span key={`b${index}`} />)}
            {Array.from({ length: Number(last.slice(8)) }, (_, index) => {
              const day = addDays(first, index);
              const count = onDay(day).length;
              return (
                <button key={day} type="button" className={day === me.today ? 'today' : undefined} aria-pressed={day === chosen}
                  aria-current={day === me.today ? 'date' : undefined} aria-label={t.planner.day(f.long(day), count)} onClick={() => choose(day)}>
                  {index + 1}
                  <span className="dots">{Array.from({ length: Math.min(count, MAX_DOTS) }, (_, dot) => <i key={dot} />)}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="card pane" aria-labelledby="chosen-title">
          <div className="pane-head"><h2 id="chosen-title" aria-live="polite">{f.long(chosen)}</h2></div>
          {waiting ?? (onDay(chosen).length > 0
            ? <ul className="list">{onDay(chosen).map((item) => <Row key={item.key} item={item} />)}</ul>
            : <p className="foot">{t.planner.nothing}</p>)}
        </section>
        {soon.length > 0 && (
          <section className="card pane wide" aria-labelledby="soon-title">
            <div className="pane-head"><h2 id="soon-title">{t.planner.soon}</h2></div>
            <ul className="list">
              {soon.map((item) => <Row key={item.key} item={item} date={f.long(item.day)} tail={t.planner.inDays(daysBetween(me.today, item.day))} />)}
            </ul>
          </section>
        )}
      </div>
      {month.days.data && <DaysMissing sources={month.days.data.sources} onRetry={() => { month.retry(); ahead.retry(); }} />}
    </>
  );
}

function Row({ item, date, tail }: { item: DayItem; date?: string; tail?: string }) {
  const t = useT();
  const content = (
    <>
      <AppMark kind={item.source.kind} className="app-mark small" />
      <span className="main">
        <span className="title">{item.title}</span>
        <div className="meta">{[date, item.meta].filter(Boolean).join(' · ')}</div>
        <span className="sr-only">{item.done && `${t.days.done}, `}{item.path ? t.nav.openApp(item.source.name) : item.source.name}</span>
      </span>
      {item.overdue && !tail && <span className="badge warn">{t.days.overdue}</span>}
      {tail && <span className="tail">{tail}</span>}
      {item.path && <ChevronRightIcon />}
    </>
  );
  const className = item.done ? 'row done' : 'row';
  return <li>{item.path ? <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a> : <div className={className}>{content}</div>}</li>;
}
