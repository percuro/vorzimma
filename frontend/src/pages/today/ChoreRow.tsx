import { useState } from 'react';
import type { Chore, ChoresToday, TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon } from '../../components/Icons';
import { TickRow } from '../../components/Tick';
import { choreEntry, useTick } from '../../hooks/useTick';
import { useSession } from '../../hooks/useSession';
import { appHref } from '../../lib/openApp';
import { joined } from '../../lib/dayItems';

/** Since when it is overdue, or that it is due today: said beside every open chore. */
export function ChoreTail({ task }: { task: Pick<Chore, 'overdue_days'> }) {
  const t = useT();
  if (task.overdue_days === 0) return <span className="tail">{t.today.dueToday}</span>;
  return <span className="tail overdue"><span className="sr-only">{t.today.overdueLabel}, </span>{t.today.overdue(task.overdue_days)}</span>;
}

/**
 * A task of the household. A tap ticks it off for whose turn it is; one open to anyone first asks who
 * did it, since the key belongs to the household. The arrow opens it in machma. With a machma that
 * cannot be ticked off from here the whole row opens it, as before.
 */
export function ChoreRow({ source, chores, task }: { source: TodaySource; chores: ChoresToday; task: Chore }) {
  const t = useT();
  const me = useSession();
  const { setChore } = useTick();
  const [asking, setAsking] = useState(false);
  const meta = joined([task.list, task.turn_name && t.today.turn(task.turn_name)]);
  if (task.id === null || task.due_on === null || !chores.people) {
    const inner = <><Badge topic="chores" /><span className="main"><span className="title">{task.title}</span><span className="meta">{meta}</span></span><ChoreTail task={task} /></>;
    if (!task.path) return <li className="row">{inner}</li>;
    return <li><a className="row" href={appHref(source.open_url, task.path)}>{inner}<span className="sr-only">{t.nav.openApp(source.name)}</span><ChevronRightIcon /></a></li>;
  }
  const own = me.display_name.toLowerCase();
  // Oneself first, as far as the names say so
  const people = [...chores.people].sort((a, b) => Number(b.name.toLowerCase() === own) - Number(a.name.toLowerCase() === own));
  const done = !!task.done;
  return (
    <TickRow
      entry={choreEntry(source, task)}
      title={task.title}
      meta={meta}
      done={done}
      finishes={!done && task.turn_name !== null}
      expanded={!done && task.turn_name === null ? asking : undefined}
      onTick={() => {
        if (done) setChore(source, task, false);
        else if (task.turn_name === null) setAsking(!asking);
        else setChore(source, task, true);
      }}
    >
      {!done && <ChoreTail task={task} />}
      {task.path && <a className="icon-button" href={appHref(source.open_url, task.path)} aria-label={`${task.title}: ${t.nav.openApp(source.name)}`}><ChevronRightIcon /></a>}
      {asking && !done && (
        <div className="who" role="group" aria-label={t.tick.who(task.title)}>
          <span aria-hidden="true">{t.tick.whoShort}</span>
          {people.map((person) => (
            <button key={person.id} type="button" className="chip" onClick={() => { setAsking(false); setChore(source, task, true, person); }}>{person.name}</button>
          ))}
        </div>
      )}
    </TickRow>
  );
}
