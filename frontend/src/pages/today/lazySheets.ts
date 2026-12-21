import { lazy } from 'react';

type Sheets = typeof import('./Sheets');

/**
 * The sheets are not part of the app's start: they are fetched right after it. Once they are here,
 * a tap opens them within the same tick, which a phone needs to bring up its keyboard for a field.
 */
let sheets: Sheets | undefined;
export const loadSheets = () => import('./Sheets').then((loaded) => (sheets = loaded));

/** Like a promise that is already kept: React takes the value without waiting. */
const kept = <T,>(value: T) => ({ then: (take: (value: T) => void) => take(value) }) as unknown as Promise<T>;

export const DetailSheet = lazy(() => (sheets ? kept({ default: sheets.DetailSheet }) : loadSheets().then((loaded) => ({ default: loaded.DetailSheet }))));
export const ShoppingSheet = lazy(() => (sheets ? kept({ default: sheets.ShoppingSheet }) : loadSheets().then((loaded) => ({ default: loaded.ShoppingSheet }))));
