import type { TodaySource } from '../../lib/types';
import type { Messages } from '../../i18n';

export interface Fault {
  /** Null: the app simply has nothing for an overview */
  badge: string | null;
  /** `info`: still to be set up, `warn`: something broke */
  tone: 'info' | 'warn';
  text: string;
  /** What this person can do about it here */
  action: 'retry' | 'profile' | 'admin' | null;
}

/** Where the profile or the administration takes the key of an app (or the address of a calendar). */
export const keyPlace = (action: 'profile' | 'admin', id: number) => (action === 'profile' ? `/profile?open=app-${id}` : `/admin?open=app-${id}-key`);

/** What it means that an app or a calendar said nothing, and the one thing to do about it. */
export function faultOf(source: Pick<TodaySource, 'kind' | 'name' | 'reason' | 'key_holder'>, admin: boolean, t: Messages): Fault {
  const m = t.today.missing;
  const { name, reason } = source;
  const mend = admin ? 'admin' : null;
  if (source.kind === 'calendar') {
    const passing = reason === 'timeout' || reason === 'unreachable' || reason === null;
    return { badge: t.today.calendarProblem.badge, tone: 'warn', text: t.today.calendarProblem.text(name, reason ?? 'unreachable'), action: passing || !admin ? 'retry' : 'admin' };
  }
  switch (reason) {
    case 'no_data':
      return { badge: null, tone: 'info', text: m.noData, action: null };
    case 'no_key':
    case 'unauthorized':
    case 'key_unreadable': {
      const household = source.key_holder === 'household';
      return { badge: m.badge[reason], tone: reason === 'no_key' ? 'info' : 'warn', text: (household ? m.householdKeyText : m.keyText)[reason](name), action: household ? mend : 'profile' };
    }
    case 'no_household_key':
    case 'no_group':
      return { badge: m.badge[reason], tone: 'info', text: admin ? m.adminSetsUp(name) : m.askAdmin(name), action: mend };
    case 'invalid':
      return { badge: m.badge.invalid, tone: 'warn', text: m.invalid(name), action: 'retry' };
    default:
      return { badge: m.badge.noAnswer, tone: 'warn', text: m.noAnswer(name), action: 'retry' };
  }
}
