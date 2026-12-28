import { useT } from '../i18n';
import { daysBetween } from '../lib/dates';
import { useFormat } from './useFormat';

/** A day within a sentence: "heute", "morgen", "am Di 29.12." */
export function useDayWords() {
  const t = useT();
  const f = useFormat();
  return (today: string, day: string) => {
    const away = daysBetween(today, day);
    return t.today.relativeDay(away < 0 ? 2 : away, f.short(day));
  };
}
