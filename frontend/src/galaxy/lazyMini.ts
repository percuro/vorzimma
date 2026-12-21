import { lazy } from 'react';

/** Not part of the app's start. Without it (offline, or an update in between) the tile shows as it always did. */
export const MiniSky = lazy(() => import('./MiniSky').then((loaded) => ({ default: loaded.MiniSky }), () => ({ default: () => null })));
