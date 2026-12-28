import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ShoppingLine } from '../lib/areaTypes';
import { apiFetch } from '../lib/api';
import { inOrder } from '../lib/inOrder';
import type { TodaySource } from '../lib/types';
import { shake } from '../lib/touch';
import { AREA, useArea, useRefused, useReread } from './useArea';

interface List {
  items: ShoppingLine[];
}

export const lineEntry = (source: Pick<TodaySource, 'id'>, line: Pick<ShoppingLine, 'id'>) => `s${source.id}-${line.id}`;

/**
 * The whole shopping list. A tick shows at once and goes back when kochma refuses it; the list is read
 * again after the last one, so that a quick row of ticks does not jump about.
 */
export function useShopping(source: TodaySource) {
  const client = useQueryClient();
  const refused = useRefused();
  const reread = useReread();
  const list = useArea<List>(source, 'shopping');
  const pending = useRef(0);

  const check = async (line: ShoppingLine, checked: boolean) => {
    const key = [AREA, source.id, 'shopping'];
    const patch = (value: boolean) => client.setQueryData<List>(key, (now) => now && { items: now.items.map((item) => (item.id === line.id ? { ...item, checked: value } : item)) });
    pending.current += 1;
    // An answer that is on its way does not know about this yet
    await client.cancelQueries({ queryKey: key });
    patch(checked);
    try {
      await inOrder(lineEntry(source, line), () => apiFetch(`/v1/sources/${source.id}/shopping/${line.id}`, { method: 'PUT', body: JSON.stringify({ checked }) }));
    } catch (error) {
      patch(!checked);
      shake(lineEntry(source, line));
      refused(error, source);
    }
    pending.current -= 1;
    if (pending.current === 0) void reread(source);
  };

  return { list, check };
}
