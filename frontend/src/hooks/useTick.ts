import { useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { Chore, HabitItem, ShoppingItem, Today, TodaySource } from '../lib/types';
import { habitMeta, nextState, stateOf, withBought, withChore, withHabit, type HabitState } from '../lib/tick';
import { inOrder } from '../lib/inOrder';
import { shake } from '../lib/touch';
import { useFeedback } from '../components/feedback-context';
import { useT } from '../i18n';
import { AREA, useRefused } from './useArea';
import { TODAY_KEY } from './useToday';

export const habitEntry = (source: TodaySource, habit: HabitItem) => `h${source.id}-${habit.id}`;
export const choreEntry = (source: TodaySource, task: Chore) => `c${source.id}-${task.id}`;
export const shoppingEntry = (source: TodaySource, item: ShoppingItem) => `s${source.id}-${item.id}`;

/**
 * Ticking off a habit, a chore and the shopping list. The page changes at once and the app is told; when it
 * refuses, the entry goes back to what it was, and the message says why.
 */
export function useTick() {
  const t = useT();
  const client = useQueryClient();
  const refused = useRefused();
  const { toast } = useFeedback();

  const write = async (source: TodaySource, entry: string, path: string, body: object, there: (day: Today) => Today, back: (day: Today) => Today) => {
    const patch = (change: (day: Today) => Today) => client.setQueryData<Today>(TODAY_KEY, (day) => day && change(day));
    // An answer that is on its way does not know about this yet
    await client.cancelQueries({ queryKey: TODAY_KEY });
    patch(there);
    try {
      await inOrder(entry, () => apiFetch(path, { method: 'PUT', body: JSON.stringify(body) }));
      // Read again where it is looked at next
      for (const queryKey of [['days'], [AREA, source.id]]) await client.invalidateQueries({ queryKey, refetchType: 'none' });
      return true;
    } catch (error) {
      patch(back);
      shake(entry);
      refused(error, source);
      void client.invalidateQueries({ queryKey: TODAY_KEY });
      return false;
    }
  };

  const setHabit = (source: TodaySource, habit: HabitItem, state: HabitState, undoable = true) => {
    if (habit.id === null || !source.habits) return;
    const { id, name, target } = habit;
    const before = stateOf(habit);
    const body = { date: source.habits.date, ...(target === null ? { done: state.done } : { value: state.value ?? 0 }) };
    void write(source, habitEntry(source, habit), `/v1/sources/${source.id}/habits/${id}`, body, (day) => withHabit(day, source.id, id, state), (day) => withHabit(day, source.id, id, before));
    const text = state.done && !habit.at_most ? t.tick.done(name) : target === null ? t.tick.open(name) : `${name}: ${habitMeta({ ...habit, ...state }, t)}`;
    toast(text, undoable ? [{ label: t.tick.undo, onClick: () => setHabit(source, { ...habit, ...state }, before, false) }] : []);
  };

  /** `person`: whom it counts for; without one whose turn it is */
  const setChore = (source: TodaySource, task: Chore, done: boolean, person: { id: number; name: string } | null = null, undoable = true) => {
    const { id, due_on, title } = task;
    if (id === null || due_on === null) return;
    const body = { due_on, done, ...(person && { done_by: person.id }) };
    void write(source, choreEntry(source, task), `/v1/sources/${source.id}/chores/${id}`, body, (day) => withChore(day, source.id, id, done), (day) => withChore(day, source.id, id, !done));
    const who = person?.name ?? task.turn_name;
    toast(!done ? t.tick.open(title) : who ? t.tick.doneFor(title, who) : t.tick.done(title), undoable && done ? [{ label: t.tick.undo, onClick: () => setChore(source, task, false, null, false) }] : []);
  };

  const setBought = (source: TodaySource, item: ShoppingItem, checked: boolean, undoable = true) => {
    const id = item.id;
    if (id === null) return;
    void write(source, shoppingEntry(source, item), `/v1/sources/${source.id}/shopping/${id}`, { checked }, (day) => withBought(day, source.id, id, checked), (day) => withBought(day, source.id, id, !checked));
    toast(checked ? t.tick.bought(item.text) : t.tick.back(item.text), undoable ? [{ label: t.tick.undo, onClick: () => setBought(source, item, !checked, false) }] : []);
  };

  /** true: it is on the list. The words of the list are kochma's, so the list is read again. */
  const add = async (source: TodaySource, text: string, once: string): Promise<boolean> => {
    try {
      await apiFetch(`/v1/sources/${source.id}/shopping`, { method: 'POST', body: JSON.stringify({ text, once }) });
    } catch (error) {
      refused(error, source);
      return false;
    }
    toast(t.tick.added(text));
    await Promise.all([TODAY_KEY, [AREA, source.id]].map((queryKey) => client.invalidateQueries({ queryKey })));
    return true;
  };

  return { tapHabit: (source: TodaySource, habit: HabitItem) => setHabit(source, habit, nextState(habit)), setHabit, setChore, setBought, add };
}
