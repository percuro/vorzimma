import type { HabitDay, HabitDays, HabitsArea } from './areaTypes';
import type { HabitItem } from './types';
import { limitAt, type HabitState } from './tick';

/** A habit as it was on a day, in the shape today's habits have. */
export function habitOn(habit: HabitDays, date: string): { item: HabitItem; planned: boolean } | null {
  const day = habit.days.find((entry) => entry.date === date);
  if (!day || day.state === 'future') return null;
  // A weekly goal has a target too, but it counts days
  const target = habit.goal_type === 'quantity' ? day.target : null;
  const value = target === null ? null : (day.value ?? 0);
  if (day.at_most && target !== null && value !== null) {
    return { item: { id: habit.id, name: habit.name, progress: null, ...limitAt(value, target), target, unit: habit.unit, at_most: true, days: [] }, planned: day.state === 'done' || day.state === 'open' };
  }
  return {
    // An amount on a day off is "extra" even when it falls short
    item: { id: habit.id, name: habit.name, progress: null, done: value !== null && target !== null ? value >= target : day.state === 'done' || day.state === 'extra_done', value, target, unit: habit.unit, at_most: false, days: [] },
    // Three times a week is done on whatever day it suits
    planned: day.state !== 'paused' && (day.state !== 'not_planned' || habit.goal_type === 'weekly_count'),
  };
}

const stateAs = (day: HabitDay, { done, value }: HabitState): HabitDay => ({ ...day, value, state: done ? 'done' : value && !day.at_most ? 'partial' : 'open' });

/** What a tick on a past day changes on the page, before pomale has answered. */
export const withHabitOn = (id: number, date: string, state: HabitState) => (area: HabitsArea): HabitsArea => ({
  ...area,
  habits: area.habits.map((habit) => (habit.id === id ? { ...habit, days: habit.days.map((day) => (day.date === date ? stateAs(day, state) : day)) } : habit)),
});
