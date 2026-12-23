import { skyAt } from '../../lib/sky';
import { isOver, type Entry } from './entries';

/** The day as the way of the sun: from six in the morning at the left to ten in the evening at the right. */
export const ARC = { from: 6 * 60, to: 22 * 60 };

/** How far along the way a minute of the day is, 0 to 1. */
export const along = (minute: number) => Math.max(0, Math.min(1, (minute - ARC.from) / (ARC.to - ARC.from)));

/** How far below its highest point the way is there, 0 to 1: the curve Arc.tsx draws. */
export const below = (share: number) => (2 * share - 1) ** 2;

export interface Mark {
  key: string;
  share: number;
  entry: Entry;
  /** Behind, whatever stands here */
  over: boolean;
  next: boolean;
}

// Closer than this two marks would lie on each other, also on a phone
const APART = 25;

/** Everything that has a time of day, as marks on the way. What is on at the same time shares one. */
export function marksOf(entries: Entry[], minute: number | null, next: Entry | null): Mark[] {
  const marks: (Mark & { minute: number })[] = [];
  for (const entry of entries.filter((found) => found.part !== 'untimed').sort((a, b) => a.minute - b.minute)) {
    const mark = { key: entry.key, minute: entry.minute, share: along(entry.minute), entry, over: minute === null || isOver(entry, minute), next: entry.key === next?.key };
    const before = marks.at(-1);
    if (!before || entry.minute - before.minute >= APART) marks.push(mark);
    // The one that is still to come, and the next one before all others, stands for both
    else if (!before.next && (mark.next || (before.over && !mark.over))) marks[marks.length - 1] = mark;
  }
  return marks;
}

/** Where the sun stands; at night there is none on the way, the moon hangs beside it. */
export const sunAt = (minute: number) => (skyAt(Math.floor(minute / 60)) === 'night' ? null : along(minute));
