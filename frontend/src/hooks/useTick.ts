import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, apiFetch, errorText } from '../lib/api';
import type { Chore, HabitItem, ShoppingItem, Today, TodaySource } from '../lib/types';
import { nextState, stateOf, withBought, withChore, withHabit, type HabitState } from '../lib/tick';
import { shake } from '../lib/touch';
import { useFeedback } from '../components/feedback-context';
import { useT } from '../i18n';
import { keyPlace } from '../pages/today/fault';
import { useSession } from './useSession';
import { TODAY_KEY } from './useToday';

export const habitEntry = (source: TodaySource, habit: HabitItem) => `h${source.id}-${habit.id}`;
export const choreEntry = (source: TodaySource, task: Chore) => `c${source.id}-${task.id}`;
export const shoppingEntry = (source: TodaySource, item: ShoppingItem) => `s${source.id}-${item.id}`;

// Several taps on one entry reach the app in their order, whichever is answered first
const underway = new Map<string, Promise<unknown>>();
function inOrder<T>(entry: string, send: () => Promise<T>): Promise<T> {
  const next = (underway.get(entry) ?? Promise.resolve()).catch(() => undefined).then(send);
  underway.set(entry, next);
  return next;
}

/**
 * Ticking off a habit, a chore and the shopping list. The page changes at once and the app is told; when it
 * refuses, the entry goes back to what it was, and the message says why.
 */
export function useTick() {
  const t = useT();
  const me = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useFeedback();

  const refused = (error: unknown, source: TodaySource) => {
    const detail = error instanceof ApiError && (error.code === 'app_key_read_only' || error.code === 'app_key_refused') ? error.detail : null;
    const holder = (detail as { params?: { holder?: string } } | null)?.params?.holder;
    // Whoever can enter the right key gets there from the message
    const place = !detail ? null : holder !== 'household' ? keyPlace('profile', source.id) : me.role === 'admin' ? keyPlace('admin', source.id) : null;
    toast(errorText(error), place ? [{ label: t.tick.toKey, onClick: () => void navigate(place) }] : []);
  };

  const write = async (source: TodaySource, entry: string, path: string, body: object, there: (day: Today) => Today, back: (day: Today) => Today) => {
    const patch = (change: (day: Today) => Today) => client.setQueryData<Today>(TODAY_KEY, (day) => day && change(day));
    // An answer that is on its way does not know about this yet
    await client.cancelQueries({ queryKey: TODAY_KEY });
    patch(there);
    try {
      await inOrder(entry, () => apiFetch(path, { method: 'PUT', body: JSON.stringify(body) }));
      await client.invalidateQueries({ queryKey: ['days'], refetchType: 'none' });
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
    const { id, name, target, unit } = habit;
    const before = stateOf(habit);
    const body = { date: source.habits.date, ...(target === null ? { done: state.done } : { value: state.value ?? 0 }) };
    void write(source, habitEntry(source, habit), `/v1/sources/${source.id}/habits/${id}`, body, (day) => withHabit(day, source.id, id, state), (day) => withHabit(day, source.id, id, before));
    const text = state.done ? t.tick.done(name) : target === null ? t.tick.open(name) : `${name}: ${t.tick.amount(state.value ?? 0, target, unit)}`;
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
    await client.invalidateQueries({ queryKey: TODAY_KEY });
    return true;
  };

  return { tapHabit: (source: TodaySource, habit: HabitItem) => setHabit(source, habit, nextState(habit)), setHabit, setChore, setBought, add };
}
