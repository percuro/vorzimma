import type { OpenAmount, SharedToday } from '../../lib/types';
import type { Messages } from '../../i18n';
import type { Format } from '../../lib/format';

/** "Du bekommst 125,50 €", "Du schuldest 4,00 €" */
export const openLine = ({ cents, currency, to_me }: OpenAmount, t: Messages, f: Format) =>
  (to_me ? t.shared.getsBack : t.shared.owes)(f.money(cents, currency));

/** What is open in one line; `hide`: only that something is. */
export function sharedLine({ open }: SharedToday, hide: boolean, t: Messages, f: Format): string {
  const [first, ...rest] = open;
  if (!first) return t.shared.even;
  if (hide) return t.shared.somethingOpen;
  return rest.length === 0 ? openLine(first, t, f) : `${openLine(first, t, f)} ${t.shared.more(rest.length)}`;
}
