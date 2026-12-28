import type { Messages } from '../../i18n';
import type { AccountKey } from '../../lib/types';

/** Connected, with an entered key, with the household's, or none needed: what the row of an app says. */
export function keyState(app: AccountKey, k: Messages['keys']): string {
  if (app.connected) return app.group_name ? k.connectedIn(app.group_name) : k.connected;
  if (app.key_holder === null) return k.noPreview;
  if (!app.has_key) return k.nothingYet;
  return app.key_holder === 'household' ? k.forHousehold : k.byKey;
}
