import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { Freq, TaskBoard } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useArea, useAreaWrite } from '../../hooks/useArea';
import { useOnce } from '../../hooks/useOnce';
import { useSending } from '../../hooks/useSending';
import { queryState } from '../../components/queryState';
import { Sheet } from '../../components/Sheet';

const FREQS: Freq[] = ['once', 'day', 'week', 'month', 'year'];

/**
 * A new task for a list of the household. From the "+" the lists are read first; what to do can be typed
 * meanwhile. `day`: the one the person is looking at.
 */
export function TaskForm({ source, day, onClose }: { source: TodaySource; day?: string; onClose: () => void }) {
  const t = useT();
  const w = useAreaT();
  const board = useArea<TaskBoard>(source, 'tasks');
  const write = useAreaWrite(source);
  const withOnce = useOnce();
  const [busy, send] = useSending(onClose);
  const [title, setTitle] = useState('');
  const [list, setList] = useState<number | null>(null);
  // Untouched it is the day looked at, or today, as soon as machma has said which day that is
  const [due, setDue] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<Freq>('once');
  const [person, setPerson] = useState<number | null>(null);
  const { lists = [], people = [], today = '' } = board.data ?? {};
  const listId = list ?? lists[0]?.id;
  const dueOn = due ?? day ?? today;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const name = title.trim();
    if (!name || listId === undefined) return;
    void send(() => write('POST', 'tasks', withOnce({ list_id: listId, title: name, due_on: dueOn || null, repeat, assignee_id: person }), w.taskAdded(name)));
  };
  return (
    <Sheet name={w.task} title={w.newTask} fields onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field"><span>{w.taskTitle}</span><input data-first value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} autoComplete="off" enterKeyHint="done" required /></label>
        {queryState([board], board.data !== undefined) ?? (
          <>
            {lists.length > 1 && (
              <label className="field">
                <span>{w.list}</span>
                <select value={listId} onChange={(event) => setList(Number(event.target.value))}>{lists.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select>
              </label>
            )}
            <div className="grid-2">
              <label className="field"><span>{w.due}</span><input type="date" value={dueOn} onChange={(event) => setDue(event.target.value)} required={repeat !== 'once'} /></label>
              <label className="field">
                <span>{w.repeats}</span>
                <select value={repeat} onChange={(event) => setRepeat(event.target.value as Freq)}>{FREQS.map((freq) => <option key={freq} value={freq}>{w.every[freq]}</option>)}</select>
              </label>
            </div>
            {repeat !== 'once' ? <p className="hint m-0">{w.finer}</p> : !dueOn && <p className="hint m-0">{w.noDue}</p>}
            {people.length > 1 && (
              <label className="field">
                <span>{w.who}</span>
                <select value={person ?? 'anyone'} onChange={(event) => setPerson(event.target.value === 'anyone' ? null : Number(event.target.value))}>
                  <option value="anyone">{w.anyone}</option>
                  {people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        <button type="submit" className="button primary" disabled={busy || listId === undefined}>{t.common.save}</button>
      </form>
    </Sheet>
  );
}
