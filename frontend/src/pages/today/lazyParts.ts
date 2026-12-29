import { lazy } from 'react';

/** Like a promise that is already kept: React takes the value without waiting. */
const kept = <T,>(value: T) => ({ then: (take: (value: T) => void) => take(value) }) as unknown as Promise<T>;

type Adding = typeof import('../areas/AddSheet');
type Searching = typeof import('../SearchSheet');
type Missing = typeof import('./Missing');
type Late = typeof import('./lateTiles');

/**
 * What stands behind the "+" and the magnifier, the list of what is missing and the tiles beside the day are not part
 * of the app's start: they are fetched right after it, while the day is on its way. Once they are here, a tap
 * on one of the two opens its sheet within the same tick, which a phone needs to bring up its keyboard for a field;
 * and the list stands there with the rest of the page.
 */
let adding: Adding | undefined;
let searching: Searching | undefined;
let missing: Missing | undefined;
let late: Late | undefined;
const loadAdding = () => import('../areas/AddSheet').then((loaded) => (adding = loaded));
const loadSearching = () => import('../SearchSheet').then((loaded) => (searching = loaded));
const loadMissing = () => import('./Missing').then((loaded) => (missing = loaded));
const loadLate = () => import('./lateTiles').then((loaded) => (late = loaded));
export const loadParts = () => Promise.all([loadAdding(), loadSearching(), loadMissing(), loadLate()]);

export const AddSheet = lazy(() => (adding ? kept({ default: adding.AddSheet }) : loadAdding().then((loaded) => ({ default: loaded.AddSheet }))));
export const SearchSheet = lazy(() => (searching ? kept({ default: searching.SearchSheet }) : loadSearching().then((loaded) => ({ default: loaded.SearchSheet }))));
export const Faults = lazy(() => (missing ? kept({ default: missing.Faults }) : loadMissing().then((loaded) => ({ default: loaded.Faults }))));
export const Tiles = lazy(() => (late ? kept({ default: late.Tiles }) : loadLate().then((loaded) => ({ default: loaded.Tiles }))));
