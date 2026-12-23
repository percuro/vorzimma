import { describe, expect, it } from 'vitest';
import type { DayItem } from './dayItems';
import { addDays } from './dates';
import { lanesOf, runsOf } from './runs';

/** An entry on every day from `from` to `until`, as dayItems splits it. */
const entry = (id: string, from: string, until: string): DayItem[] => {
  const days: DayItem[] = [];
  for (let day = from; day <= until; day = addDays(day, 1)) days.push({ day, title: id, notable: day === from, run: { id, until, hours: '' } } as DayItem);
  return days;
};
const short = (items: DayItem[]) => runsOf(items, '2026-12-14').map(({ item, from, days, open }) => [item.title, from, days, open.start, open.end]);

describe('strips over several days', () => {
  it('takes the days of the week that are covered, and says where it goes on', () => {
    expect(short(entry('trip', '2026-12-15', '2026-12-17'))).toEqual([['trip', 1, 3, false, false]]);
    // From the week before into the one after
    expect(short(entry('leave', '2026-12-10', '2026-12-24'))).toEqual([['leave', 0, 7, true, true]]);
    expect(short([{ day: '2026-12-15', title: 'one', run: null } as DayItem])).toEqual([]);
  });

  it('puts strips into one line as long as they do not meet', () => {
    const runs = runsOf([...entry('a', '2026-12-14', '2026-12-15'), ...entry('b', '2026-12-15', '2026-12-17'), ...entry('c', '2026-12-16', '2026-12-18')], '2026-12-14');
    expect(lanesOf(runs).map((lane) => lane.map((run) => run.item.title))).toEqual([['a', 'c'], ['b']]);
  });
});
