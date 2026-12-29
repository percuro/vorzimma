import type { Messages } from '../i18n';
import type { ChoresToday, HabitItem, KitchenToday, Today, TodaySource } from './types';

/** What a tick changes on the page, before the app has answered: pure functions on the day. */

export type HabitState = Pick<HabitItem, 'done' | 'value'>;

export const stateOf = ({ done, value }: HabitItem): HabitState => ({ done, value });

/** A limit at an amount: kept up to it, passed above. */
export const limitAt = (value: number, target: number): HabitState => ({ value, done: value <= target });

/** How much of today is done, from 0 to 1. */
export const shareOf = ({ done, value, target }: HabitItem): number => (done ? 1 : target ? Math.min((value ?? 0) / target, 1) : 0);

/** What stands below a habit: "5 of 20 pages", "At most 2 cups, 1 so far", or pomale's own words. */
export function habitMeta({ done, value, target, unit, at_most, progress, week }: HabitItem, t: Messages): string {
  if (target !== null) return (at_most ? t.tick.limit : t.tick.amount)(value ?? 0, target, unit);
  // pomale's words are in the language of the account over there, so what can be counted is said here
  return done ? '' : week ? t.tick.week(week.done, week.total) : (progress ?? '');
}

/** What one tap makes of a habit: done, or one more; a done one opens again, by the last step only. */
export function nextState({ done, value, target, at_most }: HabitItem): HabitState {
  if (target === null) return { done: !done, value };
  if (at_most) return limitAt((value ?? 0) + 1, target);
  const next = done ? Math.max(target - 1, 0) : (value ?? 0) + 1;
  return { done: next >= target, value: next };
}

const inSource = (day: Today, sourceId: number, change: (source: TodaySource) => TodaySource): Today => ({
  ...day,
  sources: day.sources.map((source) => (source.id === sourceId ? change(source) : source)),
});

export function withHabit(day: Today, sourceId: number, habitId: number, state: HabitState): Today {
  return inSource(day, sourceId, (source) => {
    const habits = source.habits;
    if (habits?.limits.some((item) => item.id === habitId)) {
      return { ...source, habits: { ...habits, limits: habits.limits.map((item) => (item.id === habitId ? { ...item, ...state } : item)) } };
    }
    const before = habits?.items.find((item) => item.id === habitId);
    if (!habits || !before) return source;
    const after: HabitItem = { ...before, ...state };
    if (after.days.length > 0) after.days = [...after.days.slice(0, -1), shareOf(after)];
    const step = Number(after.done) - Number(before.done);
    const items = habits.items.map((item) => (item === before ? after : item));
    return {
      ...source,
      habits: {
        ...habits,
        items,
        done: habits.done + step,
        // The short list for the page of tasks: without what is done, and with what is open again
        open: items.filter((item) => !item.done).slice(0, Math.max(habits.open.length, 8)),
        open_count: habits.open_count - step,
        last_days: habits.last_days.map((entry, index, all) => (index === all.length - 1 ? { ...entry, done: entry.done + step } : entry)),
      },
    };
  });
}

export function withChore(day: Today, sourceId: number, choreId: number, done: boolean): Today {
  return inSource(day, sourceId, (source) => {
    const chores = source.chores;
    const before = chores?.due.find((item) => item.id === choreId);
    if (!chores || !before || !!before.done === done) return source;
    const step = done ? 1 : -1;
    const changed: ChoresToday = {
      ...chores,
      due: chores.due.map((item) => (item === before ? { ...item, done } : item)),
      due_count: chores.due_count - step,
      overdue_count: chores.overdue_count - (before.overdue_days > 0 ? step : 0),
      done: chores.done + step,
      week: chores.week && { ...chores.week, done: chores.week.done + step },
    };
    return { ...source, chores: changed };
  });
}

/** How many more are due than the page has rows for. */
export const moreChores = (chores: ChoresToday) => chores.due_count - chores.due.filter((task) => !task.done).length;

export function withBought(day: Today, sourceId: number, itemId: number, checked: boolean): Today {
  return inSource(day, sourceId, (source) => {
    const kitchen = source.kitchen;
    const before = kitchen?.shopping.find((item) => item.id === itemId);
    if (!kitchen || !before || !!before.checked === checked) return source;
    const changed: KitchenToday = {
      ...kitchen,
      shopping: kitchen.shopping.map((item) => (item === before ? { ...item, checked } : item)),
      shopping_count: kitchen.shopping_count + (checked ? -1 : 1),
    };
    return { ...source, kitchen: changed };
  });
}
