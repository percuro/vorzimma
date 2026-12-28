import type { ShoppingLine } from '../lib/areaTypes';
import { apiFetch } from '../lib/api';
import type { TodaySource } from '../lib/types';
import { useArea } from './useArea';
import { useAreaTick } from './useAreaTick';

interface List {
  items: ShoppingLine[];
}

const PATH = 'shopping';

export const lineEntry = (source: Pick<TodaySource, 'id'>, line: Pick<ShoppingLine, 'id'>) => `s${source.id}-${line.id}`;

const withLine = (id: number, checked: boolean) => ({ items }: List): List => ({ items: items.map((item) => (item.id === id ? { ...item, checked } : item)) });

/** The whole shopping list, and ticking off on it. */
export function useShopping(source: TodaySource) {
  const list = useArea<List>(source, PATH);
  const tick = useAreaTick<List>(source, PATH);
  const check = (line: ShoppingLine, checked: boolean) =>
    tick(lineEntry(source, line), withLine(line.id, checked), withLine(line.id, !checked), () =>
      apiFetch(`/v1/sources/${source.id}/shopping/${line.id}`, { method: 'PUT', body: JSON.stringify({ checked }) }));
  return { list, check };
}
