import { useId, useState } from 'react';
import type { TodaySource } from '../lib/types';
import { useT } from '../i18n';
import { useAreaT } from '../i18n/areas';
import { allows } from '../hooks/useArea';
import { useSession } from '../hooks/useSession';
import { useToday } from '../hooks/useToday';
import { PlusIcon } from '../components/Icons';
import { NoApps } from '../components/NoApps';
import { queryState } from '../components/queryState';
import { HabitsPart } from './areas/HabitsPart';
import { AreaHead, ConnectHint } from './areas/shared';
import { TaskForm } from './areas/TaskForm';
import { BoardPart, ChoresPart } from './areas/TasksPart';
import { OpenApp } from './today/AppLinks';
import { Missing } from './today/Missing';
import '../styles/areas.css';

/** The tasks of the household beside one's own habits: both are ticked off here. */
export function TasksPage() {
  const t = useT();
  const w = useAreaT();
  const me = useSession();
  const { today, retry } = useToday();
  const head = <AreaHead title={t.tasks.title} />;
  const waiting = queryState([today], today.data !== undefined);
  if (waiting) return <>{head}{waiting}</>;
  const { sources } = today.data!;
  const admin = me.role === 'admin';
  const [tasks, habits] = (['machma', 'pomale'] as const).map((kind) => sources.filter((source) => source.kind === kind));
  if (tasks.length + habits.length === 0) return <>{head}{sources.length === 0 ? <NoApps admin={admin} /> : <p className="empty">{w.noApp}</p>}</>;
  const missing = (source: TodaySource) => (source.status !== 'ok' && source.reason !== 'no_data' ? <Missing key={source.id} source={source} admin={admin} onRetry={retry} /> : null);
  return (
    <>
      {head}
      <div className={tasks.length + habits.length > 1 ? 'area-parts two' : 'area-parts'}>
        {tasks.map((source) => missing(source) ?? <Tasks key={source.id} source={source} title={tasks.length > 1 ? source.name : w.tasks} />)}
        {habits.map((source) => missing(source) ?? <Habits key={source.id} source={source} title={habits.length > 1 ? source.name : w.habits} />)}
      </div>
    </>
  );
}

interface Props {
  source: TodaySource;
  title: string;
}

function Tasks({ source, title }: Props) {
  const w = useAreaT();
  const id = useId();
  const [adding, setAdding] = useState(false);
  const connected = allows(source, 'tasks');
  return (
    <section aria-labelledby={id}>
      <div className="label-row">
        <h2 className="label" id={id}>{title}</h2>
        {connected && <button type="button" className="button small quiet" onClick={() => setAdding(true)}><PlusIcon />{w.newTask}</button>}
      </div>
      {connected ? <BoardPart source={source} /> : (
        <>
          {source.chores && <ChoresPart source={source} chores={source.chores} />}
          <ConnectHint source={source}>{w.connectTasks}</ConnectHint>
        </>
      )}
      <OpenApp source={source} />
      {adding && <TaskForm source={source} onClose={() => setAdding(false)} />}
    </section>
  );
}

function Habits({ source, title }: Props) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="label-row"><h2 className="label" id={id}>{title}</h2></div>
      {source.habits && <HabitsPart source={source} habits={source.habits} />}
      <OpenApp source={source} />
    </section>
  );
}
