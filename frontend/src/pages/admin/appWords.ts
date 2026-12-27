import type { Messages } from '../../i18n';
import type { AdminApp, AppKind, AppState } from '../../lib/types';

export const KINDS: AppKind[] = ['kochma', 'pomale', 'machma', 'fahrma', 'rennma', 'leistma', 'teilma', 'calendar'];

/** The apps that read one household (a group there): its number is part of the address read */
export type GroupKind = 'kochma' | 'machma' | 'fahrma';
export const isGroupKind = (kind: AppKind): kind is GroupKind => kind === 'kochma' || kind === 'machma' || kind === 'fahrma';

/** Why an app or a calendar does not answer, as a whole sentence. */
export function whyDown(app: AdminApp, state: AppState, p: Messages['apps']): string {
  const s = p.state;
  const reason = state.reason ?? 'unreachable';
  return app.kind === 'calendar' ? `${s.down}: ${s.calendarReasons[reason]}.` : `${s.down}: ${s.reasons[reason]}. ${s.downHint}`;
}

/** The one thing about an app that needs somebody, for its row; an app that does not answer says so itself. */
export function attention(app: AdminApp, state: AppState | undefined, p: Messages['apps']): string | null {
  if (app.kind !== 'calendar' && app.key_holder !== null && isGroupKind(app.kind) && !app.group_id) return p.numberMissing;
  if (app.key_holder === 'household' && !app.household_key_hint) return app.kind === 'calendar' ? p.addressMissing : p.keyMissing;
  return state?.warning ? p.outdated : null;
}
