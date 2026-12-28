import { useState } from 'react';
import type { ChoresToday, TodaySource } from '../../lib/types';
import type { Task, TaskBoard } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useArea } from '../../hooks/useArea';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { taskEntry, useTaskTicks } from '../../hooks/useTaskTicks';
import { ChevronRightIcon } from '../../components/Icons';
import { queryState } from '../../components/queryState';
import { TickRow } from '../../components/Tick';
import { joined } from '../../lib/dayItems';
import { NEXT, occurrence, REST, withTicked } from '../../lib/tasks';
import { moreChores } from '../../lib/tick';
import { ChoreRow, ChoreTail } from '../today/ChoreRow';
import { TaskSheet } from './TaskSheet';

/** With a key that only reads or ticks: what is due today. */
export function ChoresPart({ source, chores }: { source: TodaySource; chores: ChoresToday }) {
  const t = useT();
  const more = moreChores(chores);
  return (
    <>
      {chores.due.length > 0
        ? <ul className="group">{chores.due.map((task, index) => <ChoreRow key={task.id ?? index} source={source} chores={chores} task={task} />)}</ul>
        : <p className="empty">{chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}</p>}
      {more > 0 && <p className="foot">{t.tasks.moreIn(more, source.name)}</p>}
    </>
  );
}

/** Every open task of the household, by when it is due. */
export function BoardPart({ source }: { source: TodaySource }) {
  const w = useAreaT();
  const me = useSession();
  const board = useArea<TaskBoard>(source, 'tasks');
  const { ticked, tick } = useTaskTicks(source);
  const [open, setOpen] = useState<Task | null>(null);
  const waiting = queryState([board], board.data !== undefined);
  if (waiting) return waiting;
  const { lists, people } = board.data!;
  const tasks = withTicked(board.data!, ticked);
  const own = me.display_name.toLowerCase();
  const row = (task: Task) => {
    const name = people.find(({ id }) => id === task.assignee_id)?.name ?? null;
    return (
      <TaskRow
        key={occurrence(task)}
        entry={taskEntry(source, task)}
        task={task}
        list={lists.length > 1 && lists.find(({ id }) => id === task.list_id)?.name}
        name={name}
        done={ticked.has(occurrence(task))}
        onTick={() => void tick(task, name?.toLowerCase() === own ? null : name)}
        onOpen={() => setOpen(task)}
      />
    );
  };
  const section = (status: Task['status']) => tasks.filter((task) => task.status === status);
  return (
    <>
      {tasks.length === 0 && <p className="empty">{w.noTasks}</p>}
      {NEXT.map((status) => {
        const rows = section(status);
        return rows.length > 0 && <section key={status}><h3 className="label">{w.sections[status]}</h3><ul className="group">{rows.map(row)}</ul></section>;
      })}
      {REST.map((status) => {
        const rows = section(status);
        return rows.length > 0 && <details key={status} className="behind"><summary>{`${w.sections[status]} (${rows.length})`}</summary><ul className="group">{rows.map(row)}</ul></details>;
      })}
      {open && <TaskSheet source={source} board={board.data!} task={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function TaskRow({ entry, task, list, name, done, onTick, onOpen }: { entry: string; task: Task; list: string | false | undefined; name: string | null; done: boolean; onTick: () => void; onOpen: () => void }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  return (
    <TickRow entry={entry} title={task.title} meta={joined([list, name && t.today.turn(name)])} done={done} finishes={!done} onTick={onTick}>
      {!done && (task.status === 'overdue' || task.status === 'today' ? <ChoreTail task={task} /> : task.due_on && <span className="tail">{f.short(task.due_on)}</span>)}
      {!done && <button type="button" className="icon-button" aria-label={w.details(task.title)} onClick={onOpen}><ChevronRightIcon /></button>}
    </TickRow>
  );
}
