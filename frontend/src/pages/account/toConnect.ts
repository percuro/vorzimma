import type { AccountKey } from '../../lib/types';

/**
 * The apps to connect in one go. With an invitation only those that came with it: in the others the person
 * may have no account.
 */
export function toConnect(apps: AccountKey[]): AccountKey[] {
  const open = apps.filter((app) => app.connectable && !app.connected);
  const invited = open.filter((app) => app.invited_by);
  return invited.length > 0 ? invited : open;
}
