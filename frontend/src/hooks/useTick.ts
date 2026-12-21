import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, apiFetch, errorText } from '../lib/api';
import type { HabitItem, ShoppingItem, Today, TodaySource } from '../lib/types';
import { nextState, stateOf, withBought, withHabit, type HabitState } from '../lib/tick';
import { shake } from '../lib/touch';
import { useFeedback } from '../components/feedback-context';
import { useT } from '../i18n';
import { useSession } from './useSession';
import { TODAY_KEY } from './useToday';

export const habitEntry = (source: TodaySource, habit: HabitItem) => `h${source.id}-${habit.id}`;
export const shoppingEntry = (source: TodaySource, item: ShoppingItem) => `s${source.id}-${item.id}`;

// Several taps on one entry reach the app in their order, whichever is answered first
const underway = new Map<string, Promise<unknown>>();
function inOrder<T>(entry: string, send: () => Promise<T>): Promise<T> {
  const next = (underway.get(entry) ?? Promise.resolve()).catch(() => undefined).then(send);
  underway.set(entry, next);
  return next;
}

/**
 * Ticking off a habit and the shopping list. The page changes at once and the app is told; when it
 * refuses, the entry goes back to what it was, and the message says why.
 */
export function useTick() {
  const t = useT();
  const me = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useFeedback();

  const refused = (error: unknown) => {
    const detail = error instanceof ApiError && (error.code === 'app_key_read_only' || error.code === 'app_key_refused') ? error.detail : null;
    const holder = (detail as { params?: { holder?: string } } | null)?.params?.holder;
    // Whoever can enter the right key gets there from the message
    const place = !detail ? null : holder !== 'household' ? '/profile#keys' : me.role === 'admin' ? '/admin?tab=apps' : null;
    toast(errorText(error), place ? [{ label: t.tick.toKey, onClick: () => void navigate(place) }] : []);
  };

  const write = async (entry: string, path: string, body: object, there: (day: Today) => Today, back: (day: Today) => Today) => {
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
      refused(error);
      void client.invalidateQueries({ queryKey: TODAY_KEY });
      return false;
    }
  };

  const setHabit = (source: TodaySource, habit: HabitItem, state: HabitState, undoable = true) => {
    if (habit.id === null || !source.habits) return;
    const { id, name, target, unit } = habit;
    const before = stateOf(habit);
    const body = { date: source.habits.date, ...(target === null ? { done: state.done } : { value: state.value ?? 0 }) };
    void write(habitEntry(source, habit), `/v1/sources/${source.id}/habits/${id}`, body, (day) => withHabit(day, source.id, id, state), (day) => withHabit(day, source.id, id, before));
    const text = state.done ? t.tick.done(name) : target === null ? t.tick.open(name) : `${name}: ${t.tick.amount(state.value ?? 0, target, unit)}`;
    toast(text, undoable ? [{ label: t.tick.undo, onClick: () => setHabit(source, { ...habit, ...state }, before, false) }] : []);
  };

  const setBought = (source: TodaySource, item: ShoppingItem, checked: boolean, undoable = true) => {
    const id = item.id;
    if (id === null) return;
    void write(shoppingEntry(source, item), `/v1/sources/${source.id}/shopping/${id}`, { checked }, (day) => withBought(day, source.id, id, checked), (day) => withBought(day, source.id, id, !checked));
    toast(checked ? t.tick.bought(item.text) : t.tick.back(item.text), undoable ? [{ label: t.tick.undo, onClick: () => setBought(source, item, !checked, false) }] : []);
  };

  /** true: it is on the list. The words of the list are kochma's, so the list is read again. */
  const add = async (source: TodaySource, text: string, once: string): Promise<boolean> => {
    try {
      await apiFetch(`/v1/sources/${source.id}/shopping`, { method: 'POST', body: JSON.stringify({ text, once }) });
    } catch (error) {
      refused(error);
      return false;
    }
    toast(t.tick.added(text));
    await client.invalidateQueries({ queryKey: TODAY_KEY });
    return true;
  };

  return { tapHabit: (source: TodaySource, habit: HabitItem) => setHabit(source, habit, nextState(habit)), setHabit, setBought, add };
}
