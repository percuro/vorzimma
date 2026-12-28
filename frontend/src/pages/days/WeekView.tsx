import { useSearchParams } from 'react-router-dom';
import { useSession } from '../../hooks/useSession';
import { useDays } from '../../hooks/useDays';
import { useFormat } from '../../hooks/useFormat';
import { SEVEN_DAYS, useMedia } from '../../hooks/useMedia';
import { useSwipe } from '../../hooks/useSwipe';
import { useT } from '../../i18n';
import { queryState } from '../../components/queryState';
import { DaysMissing } from '../../components/DaysMissing';
import { NoApps } from '../../components/NoApps';
import { addDays, mondayOf, validDay, weekNumber } from '../../lib/dates';
import { PeriodHead } from './PeriodHead';
import { ViewChoice } from './ViewChoice';
import { WeekAgenda } from './WeekAgenda';
import { WeekTable } from './WeekTable';

/** Monday to Sunday: what the apps and calendars say about each day, and the week in numbers. The
 * week stands in the address (?from=<a day of it>), so going back in the browser goes back a week. */
export function WeekView() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const [params, setParams] = useSearchParams();
  const start = mondayOf(validDay(params.get('from')) ?? me.today);
  const end = addDays(start, 6);
  const { days, retry } = useDays(start, end);
  const sideBySide = useMedia(SEVEN_DAYS);
  const waiting = queryState([days], days.data !== undefined);
  const today = days.data?.date ?? me.today;
  const go = (monday: string) => setParams(monday === mondayOf(today) ? {} : { from: monday });
  const before = addDays(start, -7);
  const after = addDays(start, 7);
  const { ref, glide } = useSwipe<HTMLDivElement>((direction) => () => go(direction > 0 ? after : before));
  const Week = sideBySide ? WeekTable : WeekAgenda;
  const year = start.slice(0, 4) === today.slice(0, 4) ? '' : ` ${end.slice(0, 4)}`;
  return (
    <>
      <PeriodHead
        title={t.nav.calendar}
        // The month opens on today when the week has it, else on the week's first day
        view={<ViewChoice month={false} day={start === mondayOf(today) ? today : start} today={today} />}
        period={`${f.range(start, end)}${year} · ${t.week.number(weekNumber(start))}`}
        before={{ label: t.week.before(weekNumber(before)), onTurn: () => glide(-1, () => go(before)) }}
        after={{ label: t.week.after(weekNumber(after)), onTurn: () => glide(1, () => go(after)) }}
        now={start === mondayOf(today) ? null : { label: t.week.current, onTurn: () => glide(start < today ? 1 : -1, () => go(mondayOf(today))) }}
      />
      <div className="leaf" ref={ref}>{waiting ?? (days.data!.sources.length === 0
        ? <NoApps admin={me.role === 'admin'} />
        : <><Week days={days.data!} /><DaysMissing sources={days.data!.sources} onRetry={retry} /></>
      )}</div>
    </>
  );
}
