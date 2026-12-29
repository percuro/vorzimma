import { useState } from 'react';
import type { HabitsToday, HabitItem, TodaySource } from '../../lib/types';
import type { HabitsArea } from '../../lib/areaTypes';
import { apiFetch } from '../../lib/api';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useArea } from '../../hooks/useArea';
import { useAreaTick } from '../../hooks/useAreaTick';
import { useFormat } from '../../hooks/useFormat';
import { habitEntry, useTick } from '../../hooks/useTick';
import { queryState } from '../../components/queryState';
import { habitOn, withHabitOn } from '../../lib/habitDays';
import { stateOf, type HabitState } from '../../lib/tick';
import { HabitRow } from '../today/HabitRow';

/** Today's habits, and those of the six days before it: what was forgotten then is entered now. */
export function HabitsPart({ source, habits }: { source: TodaySource; habits: HabitsToday }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const { setHabit } = useTick();
  const [chosen, setChosen] = useState(habits.date);
  const days = habits.last_days;
  // The day may have moved on since: what is no longer shown is not chosen either
  const day = days.some(({ date }) => date === chosen) ? chosen : habits.date;
  return (
    <>
      {days.length > 1 && (
        <div className="day-strip" role="group" aria-label={w.days}>
          {days.map(({ date, done, due }) => (
            <button key={date} type="button" aria-pressed={date === day} aria-current={date === habits.date ? 'date' : undefined} onClick={() => setChosen(date)}>
              <span className="sr-only">{f.long(date)}, {t.today.doneOf(done, due)}</span>
              <span className="wd" aria-hidden="true">{f.weekday(date)}</span>
              <strong aria-hidden="true">{Number(date.slice(8))}</strong>
              <span className="sum" aria-hidden="true">{done}/{due}</span>
            </button>
          ))}
        </div>
      )}
      {day !== habits.date ? <PastDay source={source} day={day} from={days[0]!.date} to={habits.date} />
        : habits.items.length + habits.limits.length > 0 ? <ul className="group">{[...habits.items, ...habits.limits].map((habit, index) => <HabitRow key={habit.id ?? index} entry={habitEntry(source, habit)} habit={habit} onSet={(state) => setHabit(source, habit, state)} />)}</ul>
          : <p className="empty">{t.today.noHabitsDue}</p>}
    </>
  );
}

function PastDay({ source, day, from, to }: { source: TodaySource; day: string; from: string; to: string }) {
  const w = useAreaT();
  const f = useFormat();
  const path = `habits?from=${from}&to=${to}`;
  const area = useArea<HabitsArea>(source, path);
  const tick = useAreaTick<HabitsArea>(source, path);
  const waiting = queryState([area], area.data !== undefined);
  if (waiting) return waiting;
  const all = area.data!.habits.flatMap((habit) => habitOn(habit, day) ?? []);
  const [planned, other] = [all.filter((entry) => entry.planned), all.filter((entry) => !entry.planned)];
  const set = (item: HabitItem, state: HabitState) => {
    const id = item.id!;
    void tick(`${habitEntry(source, item)}-${day}`, withHabitOn(id, day, state), withHabitOn(id, day, stateOf(item)), () =>
      apiFetch(`/v1/sources/${source.id}/habits/${id}`, { method: 'PUT', body: JSON.stringify({ date: day, ...(item.target === null ? { done: state.done } : { value: state.value ?? 0 }) }) }));
  };
  const rows = (entries: typeof all) => (
    <ul className="group" aria-label={f.long(day)}>
      {entries.map(({ item }) => <HabitRow key={item.id} entry={`${habitEntry(source, item)}-${day}`} habit={item} onSet={(state) => set(item, state)} />)}
    </ul>
  );
  return (
    <>
      {planned.length > 0 ? rows(planned) : <p className="empty">{w.noHabits}</p>}
      {other.length > 0 && <details className="behind"><summary>{w.notPlanned(other.length)}</summary>{rows(other)}</details>}
    </>
  );
}
