import type { Days } from '../../lib/types';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { addDays } from '../../lib/dates';
import { dayItems, type DayItem } from '../../lib/dayItems';
import { appHref } from '../../lib/openApp';
import { TOPIC, type Topic } from '../../lib/topics';
import { weekSums } from './sums';

const COUNTED: Topic[] = ['chores', 'habits', 'training', 'car'];

/** The week on a narrow screen: its numbers, then a day after the other. What goes on for several days
 * stands beside the name of each; an empty day takes one line. */
export function WeekAgenda({ days }: { days: Days }) {
  const t = useT();
  const f = useFormat();
  const items = dayItems(days, t, f);
  const sums = weekSums(days, t);
  const counted = COUNTED.filter((topic) => sums[topic]);
  return (
    <>
      {counted.length > 0 && (
        <dl className="week-sums">
          {counted.map((topic) => <div key={topic}><dt>{t.today.cardTitle[topic]}</dt><dd>{sums[topic]}</dd></div>)}
        </dl>
      )}
      <ol className="agenda">
        {Array.from({ length: 7 }, (_, index) => addDays(days.start, index)).map((day) => {
          const on = items.filter((item) => item.day === day);
          const rows = on.filter((item) => !item.run || item.path);
          const beside = on.filter((item) => item.run && !item.path);
          return (
            <li key={day} className={day === days.date ? 'now' : day < days.date ? 'past' : undefined} aria-current={day === days.date ? 'date' : undefined}>
              <h2>
                <span className="sr-only">{f.long(day)}</span>
                <span className="wd" aria-hidden="true">{f.weekday(day)}</span>
                <span className="nr" aria-hidden="true">{Number(day.slice(8))}</span>
              </h2>
              <div>
                {beside.length > 0 && <p className="beside">{beside.map((item) => [item.title, item.time].filter(Boolean).join(' ')).join(' · ')}</p>}
                {rows.length > 0 && <ul>{rows.map((item) => <li key={item.key}><Entry item={item} /></li>)}</ul>}
                {on.length === 0 && <p className="beside">{t.planner.nothing}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function Entry({ item }: { item: DayItem }) {
  const t = useT();
  const className = item.done ? 'entry done' : 'entry';
  const content = (
    <>
      <Badge topic={TOPIC[item.source.kind]} />
      <span className="title">{item.title}</span>
      <span className="sr-only"> ({item.source.name}{item.done && `, ${t.days.done}`})</span>
      {item.overdue ? <span className="badge warn">{t.days.overdue}</span> : item.time && <span className="time">{item.time}</span>}
    </>
  );
  return item.path ? <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a> : <span className={className}>{content}</span>;
}
