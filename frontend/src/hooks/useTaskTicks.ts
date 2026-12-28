import { useState } from 'react';
import type { Task } from '../lib/areaTypes';
import type { TodaySource } from '../lib/types';
import { newKey } from '../lib/once';
import { occurrence } from '../lib/tasks';
import { shake } from '../lib/touch';
import { useFeedback } from '../components/feedback-context';
import { useT } from '../i18n';
import { useAreaWrite } from './useArea';

/** `logged`: machma's entry to take back; null while the tick is on its way. */
interface Ticked {
  task: Task;
  logged: number | null;
}

export const taskEntry = (source: Pick<TodaySource, 'id'>, task: Task) => `t${source.id}-${occurrence(task)}`;

/** Ticking tasks off on the board. What was ticked off here stays in its place until the page is left. */
export function useTaskTicks(source: TodaySource) {
  const t = useT();
  const { toast } = useFeedback();
  const write = useAreaWrite(source);
  const [ticked, setTicked] = useState<ReadonlyMap<string, Ticked>>(new Map());

  const put = (task: Task, logged: number | null) => setTicked((now) => new Map(now).set(occurrence(task), { task, logged }));
  const drop = (task: Task) => setTicked((now) => new Map([...now].filter(([key]) => key !== occurrence(task))));

  const undo = async (task: Task, logged: number) => {
    drop(task);
    if (await write('POST', `tasks/log/${logged}/undo`, null, t.tick.open(task.title))) return;
    put(task, logged);
    shake(taskEntry(source, task));
  };

  /** `who`: the name of whoever it counts for, unless that is the person who ticks */
  const tick = async (task: Task, who: string | null) => {
    const before = ticked.get(occurrence(task));
    if (before) {
      if (before.logged !== null) await undo(task, before.logged);
      return;
    }
    put(task, null);
    const done = await write<{ entry_id: number }>('POST', `tasks/${task.id}/done`, { version: task.version, occurrence: task.stored_due_on, once: newKey() }, ({ entry_id }) => {
      put(task, entry_id);
      toast(who ? t.tick.doneFor(task.title, who) : t.tick.done(task.title), [{ label: t.tick.undo, onClick: () => void undo(task, entry_id) }]);
    });
    if (done) return;
    drop(task);
    shake(taskEntry(source, task));
  };

  return { ticked, tick };
}
