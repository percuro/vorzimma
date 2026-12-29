import { describe, expect, it } from 'vitest';
import type { HabitDay, HabitDays } from './areaTypes';
import { habitOn, withHabitOn } from './habitDays';

const DAY = '2026-12-14';
const habit = (day: Partial<HabitDay>, goal_type: HabitDays['goal_type'] = 'days'): HabitDays => ({
  id: 3, name: 'Lesen', goal_type, unit: null, archived: false, days: [{ date: DAY, state: 'open', value: null, target: null, at_most: false, ...day }],
});

describe('habitOn', () => {
  it('is planned while it was due, and still to be found when it was not', () => {
    expect(habitOn(habit({}), DAY)).toMatchObject({ planned: true, item: { done: false, target: null } });
    expect(habitOn(habit({ state: 'extra_done' }), DAY)).toMatchObject({ planned: true, item: { done: true } });
    expect(habitOn(habit({ state: 'not_planned' }), DAY)).toMatchObject({ planned: false });
    expect(habitOn(habit({ state: 'paused' }), DAY)).toMatchObject({ planned: false });
    expect(habitOn(habit({ state: 'future' }), DAY)).toBeNull();
    expect(habitOn(habit({}), '2026-12-13')).toBeNull();
  });

  it('offers a weekly goal on any day, without taking its target for an amount', () => {
    expect(habitOn(habit({ state: 'not_planned', target: 3 }, 'weekly_count'), DAY)).toMatchObject({ planned: true, item: { target: null, value: null } });
  });

  it('counts an amount against its target, also on a day off', () => {
    expect(habitOn(habit({ state: 'partial', value: 5, target: 20 }, 'quantity'), DAY)?.item).toMatchObject({ done: false, value: 5, target: 20 });
    expect(habitOn(habit({ state: 'extra_done', value: 5, target: 20 }, 'quantity'), DAY)?.item.done).toBe(false);
    expect(habitOn(habit({ state: 'done', value: 20, target: 20 }, 'quantity'), DAY)?.item.done).toBe(true);
  });

  it('takes a limit as kept up to its amount, and as nothing to do on a day off', () => {
    const limit = (day: Partial<HabitDay>) => habitOn(habit({ at_most: true, target: 2, ...day }, 'quantity'), DAY);
    expect(limit({ state: 'done', value: 2 })).toMatchObject({ planned: true, item: { done: true, value: 2, target: 2, at_most: true } });
    expect(limit({ state: 'open', value: 3 })).toMatchObject({ planned: true, item: { done: false, value: 3 } });
    expect(limit({ state: 'done', value: null, target: 0 })?.item).toMatchObject({ done: true, value: 0, target: 0 });
    expect(limit({ state: 'not_planned', value: 1 })?.planned).toBe(false);
  });
});

it('changes one habit on one day', () => {
  const area = { today: '2026-12-16', habits: [habit({ value: 5, target: 20 }, 'quantity'), { ...habit({}), id: 4 }] };
  const after = withHabitOn(3, DAY, { done: false, value: 6 })(area);
  expect(after.habits[0]!.days[0]).toMatchObject({ state: 'partial', value: 6 });
  expect(after.habits[1]).toBe(area.habits[1]);
  expect(withHabitOn(3, DAY, { done: true, value: 20 })(area).habits[0]!.days[0]!.state).toBe('done');
});
