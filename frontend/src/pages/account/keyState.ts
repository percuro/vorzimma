import type { Messages } from '../../i18n';
import type { AccountKey } from '../../lib/types';

/** With a key, from whom, or none needed: what the row of an app says. */
export function keyState(app: AccountKey, k: Messages['keys']): string {
  if (app.key_holder === null) return k.noPreview;
  if (!app.has_key) return k.nothingYet;
  return app.key_holder === 'household' ? k.forHousehold : k.connected;
}
