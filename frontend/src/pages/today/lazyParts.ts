import { lazy } from 'react';

/** Like a promise that is already kept: React takes the value without waiting. */
const kept = <T,>(value: T) => ({ then: (take: (value: T) => void) => take(value) }) as unknown as Promise<T>;

type Sheets = typeof import('./Sheets');
type Missing = typeof import('./Missing');
type Money = typeof import('./moneyTiles');

/**
 * The sheets, the list of what is missing and the tiles about money are not part of the app's start: they
 * are fetched right after it, while the day is on its way. Once the sheets are here, a tap opens them within
 * the same tick, which a phone needs to bring up its keyboard for a field; and the list stands there with the
 * rest of the page.
 */
let sheets: Sheets | undefined;
let missing: Missing | undefined;
let money: Money | undefined;
const loadSheets = () => import('./Sheets').then((loaded) => (sheets = loaded));
const loadMissing = () => import('./Missing').then((loaded) => (missing = loaded));
const loadMoney = () => import('./moneyTiles').then((loaded) => (money = loaded));
export const loadParts = () => Promise.all([loadSheets(), loadMissing(), loadMoney()]);

export const DetailSheet = lazy(() => (sheets ? kept({ default: sheets.DetailSheet }) : loadSheets().then((loaded) => ({ default: loaded.DetailSheet }))));
export const ShoppingSheet = lazy(() => (sheets ? kept({ default: sheets.ShoppingSheet }) : loadSheets().then((loaded) => ({ default: loaded.ShoppingSheet }))));
export const Faults = lazy(() => (missing ? kept({ default: missing.Faults }) : loadMissing().then((loaded) => ({ default: loaded.Faults }))));
export const MoneyTile = lazy(() => (money ? kept({ default: money.MoneyTile }) : loadMoney().then((loaded) => ({ default: loaded.MoneyTile }))));
export const SharedTile = lazy(() => (money ? kept({ default: money.SharedTile }) : loadMoney().then((loaded) => ({ default: loaded.SharedTile }))));
