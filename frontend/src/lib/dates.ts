/** Days between ISO calendar days (YYYY-MM-DD), independent of the device time zone. */

function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
}

/** The day `days` after an ISO day (before it when negative). */
export function addDays(iso: string, days: number): string {
  const day = parseDay(iso);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** The day itself when it is a real ISO day ("2026-02-30" is none), else null: for days in an address. */
export function validDay(iso: string | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const day = parseDay(iso);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === iso ? iso : null;
}

/** The device's clock, as the times of the entries are written: "14:05" */
export function clockNow(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Some minutes after a moment on the clock, without a zone: "2026-12-29T23:30" and 60 are "2026-12-30T00:30" */
export const plusMinutes = (local: string, minutes: number) => new Date(Date.parse(`${local.slice(0, 16)}:00Z`) + minutes * 60_000).toISOString().slice(0, 16);

/** The next full quarter of an hour, or the moment itself when it is one */
export const nextQuarter = (local: string) => plusMinutes(local, (15 - (Number(local.slice(14, 16)) % 15)) % 15);

/** A minute of the day as a moment that Format.clock can write: 870 is half past two in the afternoon */
export const clockOf = (minute: number) => `2000-01-01T${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00`;

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(iso: string): number {
  return (parseDay(iso).getUTCDay() + 6) % 7;
}

export function mondayOf(iso: string): string {
  return addDays(iso, -weekdayIndex(iso));
}

/** The number of the week (ISO 8601): week 1 is the one with the year's first Thursday. */
export function weekNumber(iso: string): number {
  const thursday = addDays(mondayOf(iso), 3);
  return Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

/** The first day of the month `months` after that of `iso`. */
export function monthStart(iso: string, months = 0): string {
  const day = parseDay(iso);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months, 1)).toISOString().slice(0, 10);
}
