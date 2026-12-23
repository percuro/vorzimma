import type { DayItem } from './dayItems';
import { addDays } from './dates';

/** Entries over several days, as strips across the days of a week. */

export interface Run {
  /** Its first day that is shown, with the words and the page of the entry */
  item: DayItem;
  /** Where the strip begins and how many days it takes, counted from the first day shown */
  from: number;
  days: number;
  /** It goes on before or after what is shown */
  open: { start: boolean; end: boolean };
}

/** The strips of the days from `start` on, the ones that begin first in front. */
export function runsOf(items: DayItem[], start: string, length = 7): Run[] {
  const days = Array.from({ length }, (_, index) => addDays(start, index));
  const runs = new Map<string, Run>();
  for (const [index, day] of days.entries()) {
    for (const item of items) {
      if (item.day !== day || !item.run) continue;
      const known = runs.get(item.run.id);
      if (known) known.days = index - known.from + 1;
      // The first of its days is the one that is in "Coming up"
      else runs.set(item.run.id, { item, from: index, days: 1, open: { start: !item.notable, end: item.run.until > days[length - 1] } });
    }
  }
  return [...runs.values()].sort((a, b) => a.from - b.from || b.days - a.days);
}

/** As few lines as possible in which no two strips cover the same day. */
export function lanesOf(runs: Run[]): Run[][] {
  const lanes: Run[][] = [];
  for (const run of runs) {
    const free = lanes.find((lane) => lane.every((other) => other.from + other.days <= run.from));
    if (free) free.push(run);
    else lanes.push([run]);
  }
  return lanes;
}
