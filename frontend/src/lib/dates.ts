/**
 * Date arithmetic on ISO calendar days (YYYY-MM-DD), independent of the device time zone.
 * Names of days and months come from Intl in the UI language (src/i18n/core.ts).
 * Taken over from pomale; the server's twin is backend/app/services/recurrence.py.
 */

export function parseDay(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** An ISO day from its parts (month 1–12). */
export function makeDay(year: number, month: number, day: number): string {
  return formatDay(new Date(Date.UTC(year, month - 1, day)));
}

export function addDays(iso: string, days: number): string {
  const date = parseDay(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDay(date);
}

/** Days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(iso: string): number {
  return (parseDay(iso).getUTCDay() + 6) % 7;
}

/** Weeks start on Monday in every language. */
export function weekStart(iso: string): string {
  return addDays(iso, -weekdayIndex(iso));
}

/** The number of days in a month (1–12). */
export function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The same day `months` later; a day the month lacks becomes its last day. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const number = y * 12 + m - 1 + months;
  const year = Math.floor(number / 12);
  const month = (number % 12) + 1;
  return makeDay(year, month, Math.min(d, lastDay(year, month)));
}

/** The calendar day and the hour (0–23) on the clock of the given time zone. */
function clockIn(timeZone: string, now: Date): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  // Some engines write midnight as "24" despite h23
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24 };
}

/**
 * Today's date in the household's time zone (not the device's). With a day end after midnight
 * (e.g. 2), the hours before it still belong to the day before: the same rule as the server's
 * recurrence.today_in, which only compares the clock hour.
 */
export function todayIn(timeZone: string, now: Date = new Date(), dayEndHour = 0): string {
  const { day, hour } = clockIn(timeZone, now);
  return hour < dayEndHour ? addDays(day, -1) : day;
}
