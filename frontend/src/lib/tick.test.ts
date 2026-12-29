import { describe, expect, it } from 'vitest';
import { CHORES, HABITS, KITCHEN } from '../test/today';
import { limitAt, moreChores, nextState, shareOf, withBought, withChore, withHabit } from './tick';
import type { HabitItem, Today } from './types';

const day: Today = { date: '2026-12-16', tomorrow: null, sources: [KITCHEN, { ...HABITS, habits: { ...HABITS.habits!, last_days: [{ date: '2026-12-15', due: 3, done: 3 }, { date: '2026-12-16', due: 3, done: 1 }] } }] };
const [reading, walking, teeth] = HABITS.habits!.items;
const habits = (today: Today) => today.sources[1].habits!;
const withHabits = (limits: HabitItem[]): Today => ({ ...day, sources: day.sources.map((source) => (source.habits ? { ...source, habits: { ...source.habits, limits } } : source)) });

describe('ticking off', () => {
  it('makes a plain habit done and open again', () => {
    expect(nextState(walking)).toEqual({ done: true, value: null });
    expect(nextState(teeth)).toEqual({ done: false, value: null });
  });

  it('counts an amount up by one, and takes back only the last step', () => {
    expect(nextState(reading)).toEqual({ done: false, value: 11 });
    expect(nextState({ ...reading, value: 19 })).toEqual({ done: true, value: 20 });
    expect(nextState({ ...reading, value: 25, done: true })).toEqual({ done: false, value: 19 });
    expect(nextState({ ...reading, value: null, target: 1 })).toEqual({ done: true, value: 1 });
    expect(shareOf(reading)).toBe(0.5);
  });

  it('knows how far a limit has gone, and counts it nowhere', () => {
    const coffee: HabitItem = { ...reading, id: 30, name: 'Kaffee', unit: 'Tassen', value: 2, target: 2, done: true, at_most: true };
    const limited = withHabits([coffee]);
    expect(limitAt(3, 2)).toEqual({ done: false, value: 3 });
    expect(nextState(coffee)).toEqual({ done: false, value: 3 });
    const after = habits(withHabit(limited, 2, 30, limitAt(3, 2)));
    expect(after.limits[0]).toMatchObject({ value: 3, done: false });
    expect([after.done, after.open_count, after.last_days]).toEqual([1, 2, habits(limited).last_days]);
  });

  it('changes every number of the day that counts the habit', () => {
    const after = habits(withHabit(day, 2, 22, { done: true, value: null }));
    expect([after.done, after.open_count, after.open.map((item) => item.name)]).toEqual([2, 1, ['Lesen']]);
    expect(after.items[1].days.at(-1)).toBe(1);
    expect(after.last_days.map((entry) => entry.done)).toEqual([3, 2]);
  });

  it('goes back to exactly what it was', () => {
    const there = withHabit(day, 2, 22, { done: true, value: null });
    expect(withHabit(there, 2, 22, { done: false, value: null })).toEqual(day);
    const bought = withBought(day, 1, 71, true);
    expect(bought.sources[0].kitchen).toMatchObject({ shopping_count: 6, shopping: [{ id: 71, checked: true }, { id: 72 }] });
    expect(withBought(bought, 1, 71, false).sources[0].kitchen!.shopping_count).toBe(7);
  });

  it('counts a line only once, and leaves the rest alone', () => {
    const once = withBought(day, 1, 71, true);
    expect(withBought(once, 1, 71, true)).toEqual(once);
    expect(withHabit(day, 2, 99, { done: true, value: null })).toEqual(day);
    expect(withHabit(day, 1, 22, { done: true, value: null })).toEqual(day);
  });

  it('a chore: open, overdue, done and the week move together, and back', () => {
    const chores: Today = { ...day, sources: [CHORES] };
    const after = withChore(chores, 5, 41, true);
    expect(after.sources[0].chores).toMatchObject({ due_count: 2, overdue_count: 0, done: 2, week: { done: 10, total: 14 } });
    // The rest that only machma shows stays the same number
    expect([moreChores(chores.sources[0].chores!), moreChores(after.sources[0].chores!)]).toEqual([1, 1]);
    expect(withChore(after, 5, 41, true)).toEqual(after);
    expect(withChore(after, 5, 41, false).sources[0].chores).toMatchObject({ due_count: 3, overdue_count: 1, done: 1, week: { done: 9, total: 14 } });
  });
});
