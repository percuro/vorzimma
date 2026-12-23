import type { ReactNode } from 'react';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { addDays, monthStart, weekdayIndex } from '../../lib/dates';
import type { DayItem } from '../../lib/dayItems';
import { lanesOf, runsOf, type Run } from '../../lib/runs';
import { TOPIC, type Topic } from '../../lib/topics';

const MAX_DOTS = 3;
// Strips in a day of the large month; what does not fit is counted
const MAX_LANES = 2;

// What one has to be there for stands before what is cooked anyway
const RANK: Topic[] = ['calendar', 'car', 'training', 'chores', 'food', 'habits', 'shopping'];
const rank = (item: DayItem) => RANK.indexOf(TOPIC[item.source.kind]);

/** A month of days to choose from. `lines`: how many names a day has room for; none: a dot for each kind of thing. */
export function Month({ of, chosen, items, lines, onChoose }: { of: string; chosen: string; items: DayItem[]; lines: number; onChoose: (day: string) => void }) {
  const t = useT();
  const f = useFormat();
  const { today } = useSession();
  const last = addDays(monthStart(of, 1), -1);
  const monday = addDays(of, -weekdayIndex(of));
  const weeks = Array.from({ length: Math.ceil((weekdayIndex(of) + Number(last.slice(8))) / 7) }, (_, index) => addDays(monday, index * 7));
  return (
    <div className={lines > 0 ? 'month large' : 'month'}>
      {Array.from({ length: 7 }, (_, index) => <span key={index} className="wd" aria-hidden="true">{f.weekday(addDays(monday, index))}</span>)}
      {weeks.map((start) => {
        const lanes = lines > 0 ? lanesOf(runsOf(items, start)) : [];
        return Array.from({ length: 7 }, (_, index) => {
          const day = addDays(start, index);
          if (day < of || day > last) return <span key={day} className="none" />;
          const on = items.filter((item) => item.day === day);
          return (
            <button key={day} type="button" className={day === today ? 'today' : day < today ? 'past' : undefined} aria-pressed={day === chosen}
              aria-current={day === today ? 'date' : undefined} onClick={() => onChoose(day)}>
              {/* Not as aria-label: the names of the day belong to what is read out */}
              <span className="sr-only">{t.planner.day(f.long(day), on.length)} </span>
              <span className="nr" aria-hidden="true">{Number(day.slice(8))}</span>
              {lines > 0 ? <Lines on={on} lanes={lanes} column={index} room={lines} /> : <Dots on={on} />}
            </button>
          );
        });
      })}
    </div>
  );
}

/** One dot for each kind of thing on the day; how many there are is in the name of the button. */
const Dots = ({ on }: { on: DayItem[] }) => (
  <span className="dots">
    {RANK.filter((topic) => on.some((item) => TOPIC[item.source.kind] === topic)).slice(0, MAX_DOTS).map((topic) => <i key={topic} className={`dot ${topic}`} />)}
  </span>
);

/** Strips first, each in the same line on all its days, then the rest by weight, then how many more there are. */
function Lines({ on, lanes, column, room }: { on: DayItem[]; lanes: Run[][]; column: number; room: number }) {
  const shown = lanes.slice(0, MAX_LANES).map((lane) => lane.find((run) => run.from <= column && column < run.from + run.days));
  const used = shown.findLastIndex((run) => run !== undefined) + 1;
  const singles = on.filter((item) => !item.run).sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  const hidden = on.filter((item) => item.run).length - shown.filter(Boolean).length;
  const all = singles.length + hidden;
  const free = room - used;
  const names = singles.slice(0, all <= free ? free : free - 1);
  const lines: ReactNode[] = shown.slice(0, used).map((run, index) => (run && run.from === column ? <Strip key={index} run={run} /> : <i key={index} className="line" />));
  return (
    <span className="lines">
      {lines}
      {names.map((item) => <i key={item.key} className={item.done ? 'line done' : 'line'}><i className={`dot ${TOPIC[item.source.kind]}`} />{item.title}</i>)}
      {all > names.length && <i className="line more">+{all - names.length}</i>}
    </span>
  );
}

const Strip = ({ run: { item, days, open } }: { run: Run }) => (
  <i className={['line', 'run', TOPIC[item.source.kind], !open.start && 'starts', !open.end && 'ends'].filter(Boolean).join(' ')} style={{ '--n': days } as React.CSSProperties}>{item.title}</i>
);
