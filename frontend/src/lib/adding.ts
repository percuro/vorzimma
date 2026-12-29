import type { AppKind, TodaySource } from './types';

/** What the "+" can put into the apps, in the order it offers it. */
export type Adding = 'shopping' | 'meal' | 'reservation' | 'task' | 'expense';

export interface Addable {
  what: Adding;
  source: TodaySource;
}

/** A line for the shopping list needs no more than the key kochma always had; the rest came with connecting. */
const WITH: [Adding, AppKind, string][] = [
  ['meal', 'kochma', 'kitchen'],
  ['reservation', 'fahrma', 'drive'],
  ['task', 'machma', 'tasks'],
  ['expense', 'teilma', 'groups'],
];

/** `more`: an app is there that could take something as well, once it is connected. */
export function addable(sources: TodaySource[]): { can: Addable[]; more: boolean } {
  const can: Addable[] = sources.filter((source) => source.kitchen).map((source) => ({ what: 'shopping', source }));
  let more = false;
  for (const [what, kind, scope] of WITH) {
    for (const source of sources.filter((entry) => entry.kind === kind)) {
      if (!source.scopes?.includes(scope)) more = true;
      else if (source.status === 'ok') can.push({ what, source });
    }
  }
  return { can, more };
}

/** As the app stands now, not as it stood at the tap: what is added or ticked off in the sheet shows in it. */
export const asItStands = (chosen: Addable, can: Addable[]): Addable => can.find(({ what, source }) => what === chosen.what && source.id === chosen.source.id) ?? chosen;
