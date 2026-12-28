import { useSearchParams } from 'react-router-dom';
import { useSession } from '../../hooks/useSession';
import { useDays } from '../../hooks/useDays';
import { useFormat } from '../../hooks/useFormat';
import { SEVEN_DAYS, useMedia } from '../../hooks/useMedia';
import { useT } from '../../i18n';
import { queryState } from '../../components/queryState';
import { Badge } from '../../components/Badge';
import { DaysMissing } from '../../components/DaysMissing';
import { ChevronRightIcon } from '../../components/Icons';
import { NoApps } from '../../components/NoApps';
import { addDays, daysBetween, monthStart, validDay } from '../../lib/dates';
import { comingUp, dayItems, joined, type DayItem } from '../../lib/dayItems';
import { appHref } from '../../lib/openApp';
import { TOPIC } from '../../lib/topics';
import { Month } from './Month';
import { PeriodHead } from './PeriodHead';
import { ViewChoice } from './ViewChoice';

// How far "Coming up" looks, and how much it shows
const AHEAD_DAYS = 60;
const MAX_AHEAD = 8;

/** A month at a glance, one of its days in full, and what is coming up. The day stands in the
 * address (?day=), so a link leads to it. */
export function MonthView() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const [params, setParams] = useSearchParams();
  const chosen = validDay(params.get('day')) ?? me.today;
  const first = monthStart(chosen);
  const month = useDays(first, addDays(monthStart(chosen, 1), -1));
  const ahead = useDays(addDays(me.today, 1), addDays(me.today, AHEAD_DAYS));
  const large = useMedia(SEVEN_DAYS);
  const tall = useMedia('(min-height: 52rem)');
  // Choosing days leaves no trail in the browser's history: back leaves the calendar
  const choose = (day: string) => setParams(day === me.today ? { view: 'month' } : { view: 'month', day }, { replace: true });
  // Another month opens on today when it is in it, else on its first day
  const turn = (months: number) => {
    const start = monthStart(chosen, months);
    choose(monthStart(me.today) === start ? me.today : start);
  };
  const waiting = queryState([month.days], month.days.data !== undefined);
  const items = month.days.data ? dayItems(month.days.data, t, f) : [];
  const onDay = items.filter((item) => item.day === chosen);
  const soon = ahead.days.data ? comingUp(dayItems(ahead.days.data, t, f), MAX_AHEAD) : [];
  return (
    <>
      <PeriodHead
        title={t.nav.calendar}
        view={<ViewChoice month day={chosen} today={me.today} />}
        period={f.month(first)}
        before={{ label: t.planner.before, onTurn: () => turn(-1) }}
        after={{ label: t.planner.after, onTurn: () => turn(1) }}
        now={first === monthStart(me.today) ? null : { label: t.today.title, onTurn: () => choose(me.today) }}
      />
      {month.days.data?.sources.length === 0 ? <NoApps admin={me.role === 'admin'} /> : (
        <div className="planner">
          <section aria-label={f.month(first)}><Month of={first} chosen={chosen} items={items} lines={large ? (tall ? 4 : 3) : 0} onChoose={choose} /></section>
          <div>
            <section aria-labelledby="chosen-title">
              <h2 id="chosen-title" aria-live="polite">{f.long(chosen)}</h2>
              {waiting ?? (onDay.length > 0
                ? <ul className="group">{onDay.map((item) => <Row key={item.key} item={item} />)}</ul>
                : <p className="foot">{t.planner.nothing}</p>)}
            </section>
            {soon.length > 0 && (
              <section aria-labelledby="soon-title">
                <h2 id="soon-title">{t.planner.soon}</h2>
                <ul className="group">
                  {soon.map((item) => <Row key={item.key} item={item} date={f.short(item.day)} tail={t.planner.inDays(daysBetween(me.today, item.day))} />)}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
      {month.days.data && <DaysMissing sources={month.days.data.sources} onRetry={() => { month.retry(); ahead.retry(); }} />}
    </>
  );
}

function Row({ item, date, tail }: { item: DayItem; date?: string; tail?: string }) {
  const t = useT();
  const meta = joined([date, item.meta]);
  const content = (
    <>
      <Badge topic={TOPIC[item.source.kind]} />
      <span className="main">
        <span className="title">{item.title}</span>
        {meta && <span className="meta">{meta}</span>}
        <span className="sr-only">{item.done && `${t.days.done}, `}{item.path ? t.nav.openApp(item.source.name) : item.source.name}</span>
        {item.overdue && !tail && <span className="badge warn">{t.days.overdue}</span>}
      </span>
      {tail && <span className="tail">{tail}</span>}
      {item.path && <ChevronRightIcon />}
    </>
  );
  const className = item.done ? 'row done' : 'row';
  return <li>{item.path ? <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a> : <div className={className}>{content}</div>}</li>;
}
