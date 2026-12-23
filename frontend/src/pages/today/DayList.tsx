import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon } from '../../components/Icons';
import { TickRow } from '../../components/Tick';
import { habitEntry, useTick } from '../../hooks/useTick';
import { appHref } from '../../lib/openApp';
import { nextState, shareOf } from '../../lib/tick';
import { ChoreRow } from './ChoreRow';
import { PARTS, partOf, type Part, type Entry } from './entries';

/** A row: a habit and a chore are ticked off right here, an entry with a page of its own opens it in its app, the rest is read. */
function EntryRow({ entry }: { entry: Entry }) {
  const t = useT();
  const { tapHabit } = useTick();
  if (entry.habit) {
    const { source, item } = entry.habit;
    return <TickRow entry={habitEntry(source, item)} title={entry.title} meta={entry.meta} done={item.done} share={shareOf(item)} finishes={nextState(item).done} onTick={() => tapHabit(source, item)} />;
  }
  if (entry.chore) return <ChoreRow {...entry.chore} />;
  const inner = (
    <>
      <Badge topic={entry.topic} />
      <span className="main">
        <span className="title">{entry.title}</span>
        {entry.meta && <span className="meta">{entry.meta}</span>}
        {entry.done && <span className="sr-only"> · {entry.topic === 'food' ? t.today.eaten : t.days.done}</span>}
      </span>
      {entry.tail}
    </>
  );
  const className = entry.done ? 'row done' : 'row';
  if (!entry.path) {
    return (
      <li className={className}>
        {inner}
        {entry.topic !== 'calendar' && <span className="sr-only">({entry.name})</span>}
      </li>
    );
  }
  return (
    <li>
      <a className={className} href={appHref(entry.openUrl, entry.path)}>
        {inner}
        <span className="sr-only">{t.nav.openApp(entry.name)}</span>
        <ChevronRightIcon />
      </a>
    </li>
  );
}

export const Rows = ({ entries }: { entries: Entry[] }) => <ul className="group">{entries.map((entry) => <EntryRow key={entry.key} entry={entry} />)}</ul>;

function Parts({ entries, now }: { entries: Entry[]; now?: Part }) {
  const t = useT();
  return (
    <ol className="parts">
      {PARTS.map((part) => {
        const rows = entries.filter((entry) => entry.part === part).sort((a, b) => a.minute - b.minute);
        if (rows.length === 0) return null;
        return (
          <li key={part}>
            <h3>{t.today.parts[part]}{part === now && <span className="now">{t.today.now}</span>}</h3>
            <Rows entries={rows} />
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A day in its parts, the part of this hour marked. `behind`: the entries that were already over when
 * the page opened; they wait folded at the end, what is ticked off here stays where it is. `foot`:
 * what the apps cut off.
 */
export function DayList({ entries, today, behind, foot = [] }: { entries: Entry[]; today: boolean; behind?: Set<string>; foot?: string[] }) {
  const t = useT();
  if (entries.length === 0) return today ? null : <p className="plan foot">{t.planner.nothing}</p>;
  const ahead = entries.filter((entry) => !behind?.has(entry.key));
  const rest = entries.filter((entry) => behind?.has(entry.key));
  return (
    <section className="plan" aria-labelledby="day-title">
      <h2 id="day-title">{t.today.dayTitle}</h2>
      <Parts entries={ahead} now={today ? partOf(new Date().getHours()) : undefined} />
      {foot.length > 0 && <p className="foot">{foot.join(' · ')}</p>}
      {rest.length > 0 && (
        <details className="behind">
          <summary>{t.today.behind(rest.length)}</summary>
          <Parts entries={rest} />
        </details>
      )}
    </section>
  );
}
