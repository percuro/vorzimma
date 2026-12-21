import { Suspense, useState, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Days, Today, TodaySource } from '../lib/types';
import { useSession } from '../hooks/useSession';
import { useToday } from '../hooks/useToday';
import { useDays } from '../hooks/useDays';
import { useFormat } from '../hooks/useFormat';
import { useSwipe } from '../hooks/useSwipe';
import { useT, type Messages } from '../i18n';
import { queryState } from '../components/queryState';
import { DaysMissing } from '../components/DaysMissing';
import { NoApps } from '../components/NoApps';
import { Sky } from '../components/Sky';
import { validDay } from '../lib/dates';
import { OtherBoard, TodayBoard } from './today/Board';
import { DayList, Rows } from './today/DayList';
import { countsOf, countsToday, daysAround, otherEntries, todayEntries, tomorrowEntries } from './today/entries';
import { DetailSheet } from './today/lazySheets';
import { Tiles, type SheetTopic } from './today/Tiles';

/**
 * The household's day under the sky of the hour: how much of it is done, a tile per app with its own
 * instrument, and everything that is on, in its part of the day. A habit is ticked off here, a tile
 * opens its details, a swipe or a tap on the row of days shows the days around (?day=).
 */
export function TodayPage() {
  const t = useT();
  const f = useFormat();
  const me = useSession();
  const admin = me.role === 'admin';
  const { today, retry } = useToday();
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState<{ id: number; topic: SheetTopic } | null>(null);

  const date = today.data?.date ?? me.today;
  const around = daysAround(date);
  const { days, retry: retryDays } = useDays(around[0], around[6]);
  const asked = validDay(params.get('day'));
  const chosen = asked && around.includes(asked) ? asked : date;
  const go = (day: string) => setParams(day === date ? {} : { day }, { replace: true });
  const { ref, glide } = useSwipe<HTMLDivElement>((direction) => {
    const next = around[around.indexOf(chosen) + direction];
    return next ? () => go(next) : null;
  });

  const waiting = queryState([today], today.data !== undefined);
  if (waiting) return <><Sky /><h1 className="sr-only">{t.today.title}</h1>{waiting}</>;
  const day = today.data!;
  // The sheet follows what is ticked off in it
  const open = sheet && day.sources.find((source) => source.id === sheet.id);
  return (
    <>
      <Sky />
      <div className="days" role="group" aria-label={t.today.pickDay}>
        {around.map((entry) => {
          const { habits, chores } = entry === date ? countsToday(day) : countsOf(days.data, entry);
          const [done, all] = [habits.done + chores.done, habits.due + chores.due];
          return (
            <button
              key={entry}
              type="button"
              aria-pressed={entry === chosen}
              aria-current={entry === date ? 'date' : undefined}
              onClick={() => { if (entry !== chosen) glide(entry > chosen ? 1 : -1, () => go(entry)); }}
            >
              <span>{entry === date ? t.today.title : f.weekday(entry)} </span>
              <b>{Number(entry.slice(8))}</b>
              <span className="sr-only">, {f.long(entry)}{all > 0 && `, ${t.today.doneOf(done, all)}`}</span>
              <i style={{ '--p': `${all > 0 ? (done / all) * 100 : 0}%` } as CSSProperties} />
            </button>
          );
        })}
      </div>
      <div className="leaf" ref={ref}>
        {chosen === date
          ? <TodayLeaf day={day} days={days.data} name={me.display_name} admin={admin} onRetry={retry} onOpen={(source, topic) => setSheet({ id: source.id, topic })} />
          : <OtherLeaf day={chosen} today={date} days={days.data} waiting={queryState([days], days.data !== undefined)} onRetry={retryDays} />}
      </div>
      {open && <Suspense><DetailSheet source={open} topic={sheet.topic} day={date} days={days.data} onClose={() => setSheet(null)} /></Suspense>}
    </>
  );
}

/** What the apps cut off: "and 3 more in machma". */
function moreLines(day: Today, t: Messages): string[] {
  const lines: string[] = [];
  for (const source of day.sources) {
    if (source.chores && source.chores.due_count > source.chores.due.length) lines.push(t.tasks.moreIn(source.chores.due_count - source.chores.due.length, source.name));
    const events = source.calendar ? source.calendar.events_count - source.calendar.events.length : 0;
    if (events > 0) lines.push(t.today.moreEvents(events));
  }
  return lines;
}

function TodayLeaf({ day, days, name, admin, onRetry, onOpen }: { day: Today; days: Days | undefined; name: string; admin: boolean; onRetry: () => void; onOpen: (source: TodaySource, topic: SheetTopic) => void }) {
  const t = useT();
  const f = useFormat();
  const later = day.tomorrow ? tomorrowEntries(day, day.tomorrow, t, f) : null;
  return (
    <>
      <TodayBoard day={day} name={name} />
      {day.sources.length === 0 && <NoApps admin={admin} />}
      <div className="cols">
        <Tiles sources={day.sources} days={days} day={day.date} admin={admin} onRetry={onRetry} onOpen={onOpen} />
        <div>
          <DayList entries={todayEntries(day, t, f)} today foot={moreLines(day, t)} />
          {later && later.entries.length > 0 && (
            <section className="plan" aria-labelledby="tomorrow-title">
              <h2 id="tomorrow-title">{t.today.tomorrowTitle(f.long(day.tomorrow!))}</h2>
              <Rows entries={later.entries} />
              {later.more > 0 && <p className="foot">{t.today.more(later.more)}</p>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

function OtherLeaf({ day, today, days, waiting, onRetry }: { day: string; today: string; days: Days | undefined; waiting: ReactNode; onRetry: () => void }) {
  const t = useT();
  const f = useFormat();
  return (
    <>
      <OtherBoard day={day} today={today} days={days} />
      <div className="single">
        {waiting ?? <DayList entries={otherEntries(days!, day, t, f)} today={false} />}
        {days && <DaysMissing sources={days.sources} onRetry={onRetry} />}
      </div>
    </>
  );
}
