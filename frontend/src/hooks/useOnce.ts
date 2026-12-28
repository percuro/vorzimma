import { useRef } from 'react';
import { newKey } from '../lib/once';

/**
 * Gives what a form sends its key (lib/once.ts): the same one as long as the content is the same, so that
 * a second tap after a lost answer is the same entry, and what was corrected is a new one.
 */
export function useOnce() {
  const last = useRef({ content: '', once: '' });
  return <T extends object>(body: T): T & { once: string } => {
    const content = JSON.stringify(body);
    if (last.current.content !== content) last.current = { content, once: newKey() };
    return { ...body, once: last.current.once };
  };
}
