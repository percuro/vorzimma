import { useCallback, useSyncExternalStore } from 'react';

/** Whether the window is like this: only where a page is built differently; what only moves is for CSS. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback((changed: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

/** Wide enough for seven days side by side that can still be read */
export const SEVEN_DAYS = '(min-width: 60rem)';
