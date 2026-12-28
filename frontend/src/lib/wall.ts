/** The screen on the wall (backend: schemas/display.py). */
import type { Backdrop, CalendarEvent } from './types';

/** For the administration */
export interface DisplayRead {
  id: number;
  name: string;
  created_by: string;
  /** The account it reads with is active; otherwise the screen stays empty */
  active: boolean;
  created_at: string;
  opened: boolean;
  device: string | null;
  last_seen_at: string | null;
  code_expires_at: string | null;
}

export interface DisplayCode {
  display: DisplayRead;
  url: string;
  code: string;
  expires_at: string;
}

export interface WallMeal {
  slot: string | null;
  title: string | null;
  kind: string;
  done: boolean;
  daytime: 'morning' | 'midday' | 'evening' | null;
}

export interface WallTask {
  title: string;
  done: boolean;
  overdue_days: number;
  /** Whose turn it is, or who did it */
  name: string | null;
}

export type WallEvent = Pick<CalendarEvent, 'title' | 'starts_on' | 'ends_on' | 'starts_at' | 'ends_at'>;

export interface WallDay {
  day: string;
  meals: WallMeal[];
  tasks: WallTask[];
  events: WallEvent[];
}

export interface WallRead {
  name: string;
  version: string;
  date: string;
  timezone: string;
  backdrop: Backdrop;
  days: WallDay[];
  has_meals: boolean;
  has_tasks: boolean;
  has_events: boolean;
  missing: { name: string; reason: string | null }[];
}

/** A moment on the household's clock, whatever zone the device is set to: "2026-12-28T17:42" */
export const momentIn = (timezone: string, at: Date): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(at)
    .replace(' ', 'T');

/** From ten in the evening until six nobody reads it from afar, and it may hang in a hall beside a bedroom. */
export const isNight = (moment: string) => {
  const hour = Number(moment.slice(11, 13));
  return hour >= 22 || hour < 6;
};

/** An appointment that lies behind us on that day */
export const isOver = (event: WallEvent, moment: string) => event.ends_at !== null && event.ends_at.slice(0, 16) <= moment;

/**
 * What fits on a screen nobody can scroll: everything when it is short enough, otherwise what still lies
 * ahead comes first and what is over goes. `more`: how many are not shown and still open.
 */
export function fit<T>(list: T[], room: number, over: (entry: T) => boolean): { shown: T[]; more: number } {
  if (list.length <= room) return { shown: list, more: 0 };
  const open = list.filter((entry) => !over(entry));
  // The line that says how many are left takes a place too
  if (open.length <= room) return { shown: open, more: 0 };
  return { shown: open.slice(0, room - 1), more: open.length - (room - 1) };
}
