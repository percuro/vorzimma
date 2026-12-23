import type { Days } from '../../lib/types';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { CheckIcon } from '../../components/Icons';
import { addDays } from '../../lib/dates';
import { dayItems, type DayItem } from '../../lib/dayItems';
import { appHref } from '../../lib/openApp';
import { lanesOf, runsOf, type Run } from '../../lib/runs';
import { TOPIC, type Topic } from '../../lib/topics';
import { habitsOn, weekSums } from './sums';

// The rows, from what stands fixed to what one does oneself
const AREAS: Topic[] = ['calendar', 'food', 'car', 'chores', 'training', 'habits'];

/** Seven days side by side, a row per area: along a row one sees the week of the car or of the kitchen,
 * down a column the day. An entry over several days is one strip across them. */
export function WeekTable({ days }: { days: Days }) {
  const t = useT();
  const f = useFormat();
  const items = dayItems(days, t, f);
  const sums = weekSums(days, t);
  const week = Array.from({ length: 7 }, (_, index) => addDays(days.start, index));
  const areas = AREAS.filter((area) => days.sources.some((source) => source.status === 'ok' && TOPIC[source.kind] === area));
  const mark = (day: string) => (day === days.date ? 'now' : day < days.date ? 'past' : undefined);
  return (
    <div className="week-pane"><table className="week">
      <caption className="sr-only">{t.week.title}, {f.range(days.start, days.end)}</caption>
      <colgroup><col className="areas" />{week.map((day) => <col key={day} className={mark(day)} />)}</colgroup>
      <thead>
        <tr>
          <td />
          {week.map((day) => (
            <th key={day} scope="col" className={mark(day)} aria-current={day === days.date ? 'date' : undefined}>
              <span className="sr-only">{f.long(day)}</span>
              <span className="wd" aria-hidden="true">{f.weekday(day)}</span>
              <span className="nr" aria-hidden="true">{Number(day.slice(8))}</span>
            </th>
          ))}
        </tr>
      </thead>
      {areas.map((area) => {
        const own = items.filter((item) => TOPIC[item.source.kind] === area);
        const lanes = lanesOf(runsOf(own, days.start));
        const single = own.filter((item) => !item.run);
        const head = (
          <th scope="rowgroup" rowSpan={lanes.length + 1}>
            <Badge topic={area} />
            <span className="name">{t.today.cardTitle[area]}</span>
            {sums[area] && <span className="sum">{sums[area]}</span>}
          </th>
        );
        return (
          <tbody key={area}>
            {lanes.map((lane, index) => <tr key={index} className="across">{index === 0 && head}<Lane runs={lane} week={week} mark={mark} /></tr>)}
            <tr>
              {lanes.length === 0 && head}
              {week.map((day) => (
                <td key={day} className={mark(day)}>
                  {area === 'habits'
                    ? <Habits {...habitsOn(days, day)} />
                    : <Entries items={single.filter((item) => item.day === day)} />}
                </td>
              ))}
            </tr>
          </tbody>
        );
      })}
    </table></div>
  );
}

function Lane({ runs, week, mark }: { runs: Run[]; week: string[]; mark: (day: string) => string | undefined }) {
  const cells = [];
  for (let index = 0; index < week.length;) {
    const run = runs.find((one) => one.from === index);
    cells.push(run
      ? <td key={index} colSpan={run.days} className={mark(week[index]) === 'past' && mark(week[index + run.days - 1]) === 'past' ? 'past' : undefined}><Strip run={run} /></td>
      : <td key={index} className={mark(week[index])} />);
    index += run?.days ?? 1;
  }
  return cells;
}

/** An entry over several days, with its hours, and how long it goes on where the week ends first. */
function Strip({ run: { item, open } }: { run: Run }) {
  const t = useT();
  const f = useFormat();
  const hours = item.run!.hours || (open.end && t.today.until(f.short(item.run!.until)));
  const className = ['run', TOPIC[item.source.kind], !open.start && 'starts', !open.end && 'ends'].filter(Boolean).join(' ');
  const content = <><span className="title">{item.title}</span>{hours && <span className="time">{hours}</span>}<span className="sr-only"> ({item.source.name})</span></>;
  return item.path ? <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a> : <span className={className}>{content}</span>;
}

function Entries({ items }: { items: DayItem[] }) {
  if (items.length === 0) return null;
  return <ul>{items.map((item) => <li key={item.key}><Entry item={item} /></li>)}</ul>;
}

/** What it is, above it when, and its state in words. A link where the app has a page for it. */
function Entry({ item }: { item: DayItem }) {
  const t = useT();
  const className = item.done ? 'entry done' : 'entry';
  const content = (
    <>
      {item.time && <span className="time">{item.time}</span>}
      <span className="title">{item.done && <CheckIcon />}{item.title}</span>
      {item.overdue && <span className="badge warn">{t.days.overdue}</span>}
      <span className="sr-only"> ({item.source.name}{item.done && `, ${t.days.done}`})</span>
    </>
  );
  return item.path ? <a className={className} href={appHref(item.source.open_url, item.path)}>{content}</a> : <span className={className}>{content}</span>;
}

function Habits({ due, done }: { due: number; done: number }) {
  const t = useT();
  if (due === 0) return null;
  return (
    <span className="entry">
      <span className="title">{done >= due && <CheckIcon />}{t.week.of(done, due)}</span>
      <progress max={due} value={Math.min(done, due)} aria-hidden="true" />
    </span>
  );
}
