/** Formatting for display; depends on the interface language. */

export type Language = 'de' | 'en';

/** Intl locale for a language: the browser's regional variant if it matches (de-AT, en-US …). */
export function intlLocale(lang: Language): string {
  const browser = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  return browser.find((l) => l?.toLowerCase().startsWith(lang)) ?? (lang === 'de' ? 'de-DE' : 'en-GB');
}

export interface Format {
  lang: Language;
  /** A calendar day ("2026-12-01" or the start of a timestamp): "01.12.2026" */
  date(iso: string | null | undefined): string;
  /** A moment stored by the server in UTC ("2026-12-01T07:00:00"), in the device's time zone: "01.12.2026, 08:00" */
  moment(utc: string): string;
  /** The weekday of a day, short, for the band of the calendar leaf: "Di", "Tue" */
  weekday(iso: string): string;
  /** A day near today: "Di 8.12.", "Tue 8 Dec" */
  short(iso: string): string;
  /** A day in words, for screen readers: "Dienstag, 8. Dezember", "Tuesday 8 December" */
  long(iso: string): string;
  /** Several days: "14.–20. Dezember", "14–20 December" */
  range(start: string, end: string): string;
  /** "Dezember 2026" */
  month(iso: string): string;
  /** The time of a wall-clock moment without a zone ("2026-12-01T14:00:00"), as it stands: "14:00" */
  clock(local: string): string;
  /** An amount in cents, without its sign: "23,50 €", "€23.50" */
  money(cents: number, currency: string): string;
  /** Cents as whole euros, for an overview, without their sign: "1.240 €", "€1,240" */
  euros(cents: number): string;
  /** A whole number with separators: "48.210", "48,210" */
  number(value: number): string;
}

const utcDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const DASH = '–';

export function createFormat(lang: Language): Format {
  const locale = intlLocale(lang);
  const dates = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const moments = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const longDays = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const dayMonths = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const months = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortMonths = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  // Read as UTC and shown in UTC: the time stays what the app sent, whatever the device's zone
  const clocks = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  const numbers = new Intl.NumberFormat(locale);
  const wholeEuros = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  // "Di." → "Di": the band of the leaf is narrow
  const weekday = (iso: string) => weekdays.format(utcDay(iso)).replace(/\.$/, '');
  return {
    lang,
    date: (iso) => (iso ? dates.format(utcDay(iso)) : DASH),
    weekday,
    short: (iso) => {
      const day = utcDay(iso);
      if (lang === 'de') return `${weekday(iso)} ${day.getUTCDate()}.${day.getUTCMonth() + 1}.`;
      return `${weekday(iso)} ${shortMonths.format(day)}`;
    },
    long: (iso) => longDays.format(utcDay(iso)),
    range: (start, end) => dayMonths.formatRange(utcDay(start), utcDay(end)),
    month: (iso) => months.format(utcDay(iso)),
    moment: (utc) => moments.format(new Date(/[zZ]|[+-]\d\d:\d\d$/.test(utc) ? utc : `${utc}Z`)),
    clock: (local) => clocks.format(new Date(`${local.slice(0, 19)}Z`)),
    money: (cents, currency) => {
      try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Math.abs(cents) / 100);
      } catch {
        // A currency Intl does not know: the amount with its code
        return `${numbers.format(Math.abs(cents) / 100)} ${currency}`;
      }
    },
    euros: (cents) => wholeEuros.format(Math.round(Math.abs(cents) / 100)),
    number: (value) => numbers.format(value),
  };
}
