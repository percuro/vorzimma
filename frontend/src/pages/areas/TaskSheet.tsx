import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { Task, TaskBoard } from '../../lib/areaTypes';
import { useAreaT } from '../../i18n/areas';
import { useAreaWrite } from '../../hooks/useArea';
import { useDayWords } from '../../hooks/useDayWords';
import { useFormat } from '../../hooks/useFormat';
import { useOnce } from '../../hooks/useOnce';
import { useSending } from '../../hooks/useSending';
import { Sheet } from '../../components/Sheet';
import { addDays } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { OpenApp } from '../today/AppLinks';

/** A task: on another day, somebody else's, or not this time. Everything else about it is machma's. */
export function TaskSheet({ source, board, task, onClose }: { source: TodaySource; board: TaskBoard; task: Task; onClose: () => void }) {
  const w = useAreaT();
  const f = useFormat();
  const dayWords = useDayWords();
  const write = useAreaWrite(source);
  const withOnce = useOnce();
  const [busy, send] = useSending(onClose);
  const { today, lists, people } = board;
  const [day, setDay] = useState(addDays(task.due_on && task.due_on > today ? task.due_on : today, 1));
  const { title, version } = task;
  const repeats = task.rule.freq !== 'once';
  const turns = task.assign_mode === 'rotation';
  const able = turns ? people.filter(({ id }) => task.rotation.includes(id)) : people;

  const postpone = (event: FormEvent) => {
    event.preventDefault();
    void send(() => write('POST', `tasks/${task.id}/postpone`, { version, due_on: day }, w.postponed(title, dayWords(today, day))));
  };
  const handOver = (id: number | null, name: string) =>
    void send(() => write('POST', `tasks/${task.id}/hand-over`, { version, assign_mode: task.assign_mode, user_id: id }, id === null ? w.forAnyone(title) : w.handedOver(title, name)));
  const skip = () => void send(() => write('POST', `tasks/${task.id}/skip`, withOnce({ version, occurrence: task.stored_due_on }), w.skipped(title)));
  const person = (id: number | null, name: string) => (
    <button key={id ?? 'anyone'} type="button" className="chip" aria-pressed={task.assignee_id === id} disabled={busy || task.assignee_id === id} onClick={() => handOver(id, name)}>{name}</button>
  );
  return (
    <Sheet
      name={w.task}
      title={title}
      text={joined([lists.find(({ id }) => id === task.list_id)?.name, task.due_on && f.long(task.due_on), repeats && (task.rule.interval === 1 ? w.every[task.rule.freq] : w.repeats)])}
      onClose={onClose}
    >
      {task.note && <p className="txt says">{task.note}</p>}
      <form className="form" onSubmit={postpone}>
        <label className="field"><span>{w.postponeTo}</span><input type="date" value={day} min={today} onChange={(event) => setDay(event.target.value)} required /></label>
        <button type="submit" className="button primary" disabled={busy || day === task.due_on}>{w.postpone}</button>
      </form>
      {people.length > 1 && (
        <fieldset className="picks">
          <legend>{w.handOver}</legend>
          <div className="chips">
            {able.map(({ id, name }) => person(id, name))}
            {!turns && person(null, w.anyone)}
          </div>
        </fieldset>
      )}
      {repeats && <div className="sheet-actions"><button type="button" className="button" disabled={busy} onClick={skip}>{w.skip}</button></div>}
      <OpenApp source={source} path={task.path} />
    </Sheet>
  );
}
