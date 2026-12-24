/** Where the profile or the administration takes the key of an app (or the address of a calendar). */
export const keyPlace = (action: 'profile' | 'admin', id: number) => (action === 'profile' ? `/profile?open=app-${id}` : `/admin?open=app-${id}-key`);
