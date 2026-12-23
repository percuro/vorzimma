import { skyAt } from '../../lib/sky';
import { isOver, type Entry } from './entries';

/** The day as the way of the sun: from six in the morning at the left to ten in the evening at the right. */
export const ARC = { from: 6 * 60, to: 22 * 60 };

/** How far along the way a minute of the day is, 0 to 1. */
export const along = (minute: number) => Math.max(0, Math.min(1, (minute - ARC.from) / (ARC.to - ARC.from)));

// The way is the top of an ellipse, this much of its width: rounder at the top than a parabola of the same height
const BOW = 0.87;
/** From the middle of the ellipse up to a point of the way, of its half height; `out`: from the top (0) to the foot (1) */
const up = (out: number) => Math.sqrt(1 - (BOW * out) ** 2);

/** How far below its highest point the way is there, 0 to 1. */
export const below = (share: number) => (1 - up(2 * share - 1)) / (1 - up(1));

/** The same curve as a path in a square of 100. */
export const WAY = `M0 100A${50 / BOW} ${100 / (1 - up(1))} 0 0 1 100 100`;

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
