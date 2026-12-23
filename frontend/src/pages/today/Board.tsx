import type { Days, Today } from '../../lib/types';
import type { Format } from '../../lib/format';
import type { Messages } from '../../i18n';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { clockOf } from '../../lib/dates';
import { Arc } from './Arc';
import { marksOf, sunAt } from './arcMarks';
import { countsOf, countsToday, nextOf, type DayCounts, type Entry } from './entries';

/** What stands large on the board, and the line below it. */
interface Headline { words: string; time?: string; line?: string; /** It says itself how much is open */ counts?: boolean }

/** The day at a glance: the way of the sun with what is on, and inside it the one thing that comes next. */
export function TodayBoard({ day, entries, name, minute }: { day: Today; entries: Entry[]; name: string; minute: number }) {
  const t = useT();
  const f = useFormat();
  const { habits, chores } = countsToday(day);
  const [done, all] = [habits.done + chores.done, habits.due + chores.due];
  const next = nextOf(entries, minute);
  const { words, time, line, counts } = headline(day, entries, next, minute, all - done, t, f);
  const quiet = quietOf(day);
  const sum = [all > done && !counts && `${t.today.openThings(all - done, overdueOf(day))}.`, quiet > 0 && t.today.quietApps(quiet)].filter(Boolean).join(' ');
  const sun = sunAt(minute);
  return (
    <section className="board">
      <Arc marks={marksOf(entries, minute, next)} sun={sun} gone={sun ?? (minute < 12 * 60 ? 0 : 1)} light={all > 0 ? done / all : 0} />
      <div className="say">
        <h1 data-title={t.today.title}>{all > 0 && done === all ? t.today.allDone(name) : t.today.greeting(Math.floor(minute / 60), name)}</h1>
        <p className="next">{time && <><span className="num">{time}</span> </>}{words}</p>
        {line && <p className="when">{line}</p>}
        {sum && <p className="sum">{sum}</p>}
      </div>
    </section>
  );
}

/** The next thing with an hour; else a meal of these hours; else how much is open; else that nothing is. */
function headline(day: Today, entries: Entry[], next: ReturnType<typeof nextOf>, minute: number, open: number, t: Messages, f: Format): Headline {
  if (next) {
    const { from, title, place } = next.clock;
    return { words: title, time: f.clock(clockOf(from)), line: [t.today.inTime(from - minute), place].filter(Boolean).join(' · ') };
  }
  const meal = entries.find((entry) => entry.topic === 'food' && !entry.done && entry.part !== 'untimed' && Math.abs(entry.minute - minute + 60) < 240);
  if (meal) return { words: meal.title, line: [t.today.cardTitle.food, meal.meta].filter(Boolean).join(' · ') };
  if (open > 0) return { words: t.today.openThings(open, 0), line: overdueOf(day) > 0 ? t.today.overdueOfThem(overdueOf(day)) : undefined, counts: true };
  // An app that did not answer may well know of something
  return { words: day.sources.length === 0 || quietOf(day) > 0 ? f.long(day.date) : t.today.nothingLeft };
}

const quietOf = (day: Today) => day.sources.filter((source) => source.status === 'error' && source.kind !== 'calendar').length;
const overdueOf = (day: Today) => day.sources.reduce((sum, source) => sum + (source.chores?.overdue_count ?? 0), 0);

/** Another day: what was done, or what is coming. */
export function OtherBoard({ day, today, days, entries }: { day: string; today: string; days: Days | undefined; entries: Entry[] }) {
  const t = useT();
  const f = useFormat();
  return (
    <section className="board">
      <Arc marks={marksOf(entries, day < today ? null : 0, null)} gone={day < today ? 1 : 0} />
      <div className="say">
        <h1 className="next">{f.long(day)}</h1>
        <p className="sum">{days ? otherSummary(countsOf(days, day), day < today, t) : t.common.loading}</p>
      </div>
    </section>
  );
}

function otherSummary({ habits, chores }: DayCounts, past: boolean, t: Messages): string {
  const of = ({ done, due }: { done: number; due: number }, word: (n: number) => string) => (due > 0 ? `${t.week.of(done, due)} ${word(due)}` : null);
  if (past) {
    const parts = [of(habits, t.today.habitsWord), of(chores, t.today.choresWord)].filter(Boolean);
    return parts.length ? t.today.wasDone(parts.join(` ${t.today.and} `)) : t.today.nothingCounted;
  }
  return chores.due > 0 ? t.today.willBeDue(`${chores.due} ${t.today.choresWord(chores.due)}`) : t.today.nothingDue;
}
