import { useT } from '../i18n';
import { daysBetween } from '../lib/dates';
import { useFormat } from './useFormat';

/** Moments as seen from a day: one on another day says which, "morgen 07:30", "Mo 14.12. 18:00". */
export function useMoments(day: string) {
  const t = useT();
  const f = useFormat();
  const at = (local: string) => {
    const away = daysBetween(day, local.slice(0, 10));
    return away === 0 ? f.clock(local) : `${away === 1 ? t.today.relativeDay(1, '') : f.short(local)} ${f.clock(local)}`;
  };
  const span = (start: string, end: string) => (start.slice(0, 10) === end.slice(0, 10) ? `${at(start)}–${f.clock(end)}` : `${at(start)} – ${at(end)}`);
  return { at, span };
}
