import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Changes what the address says about a page and keeps the rest of it: which app, what is shown. */
export function useAddress(): [URLSearchParams, (change: Record<string, string | null>, options?: { replace?: boolean }) => void] {
  const [params, setParams] = useSearchParams();
  const change = useCallback(
    (changes: Record<string, string | null>, options?: { replace?: boolean }) =>
      setParams((now) => {
        const next = new URLSearchParams(now);
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) next.delete(name);
          else next.set(name, value);
        }
        return next;
      }, options),
    [setParams],
  );
  return [params, change];
}
