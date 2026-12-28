import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { inOrder } from '../lib/inOrder';
import type { TodaySource } from '../lib/types';
import { shake } from '../lib/touch';
import { AREA, useRefused, useReread } from './useArea';

/**
 * Ticks in an area (`path` as read with useArea). The page changes at once (`there`) and goes back (`back`)
 * when the app refuses it. Read again after the last one, so that a quick row of ticks does not jump about.
 */
export function useAreaTick<T>(source: Pick<TodaySource, 'id'>, path: string) {
  const client = useQueryClient();
  const refused = useRefused();
  const reread = useReread();
  const pending = useRef(0);
  return async (entry: string, there: (now: T) => T, back: (now: T) => T, send: () => Promise<unknown>) => {
    const queryKey = [AREA, source.id, path];
    const patch = (change: (now: T) => T) => client.setQueryData<T>(queryKey, (now) => now && change(now));
    pending.current += 1;
    // An answer that is on its way does not know about this yet
    await client.cancelQueries({ queryKey });
    patch(there);
    try {
      await inOrder(entry, send);
    } catch (error) {
      patch(back);
      shake(entry);
      refused(error, source);
    }
    pending.current -= 1;
    if (pending.current === 0) void reread(source);
  };
}
