import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { calm } from '../lib/touch';

export type Direction = 1 | -1;

/**
 * Leafing through days and weeks with a finger: the page follows it, and beyond a certain way (or
 * with a flick) it glides on. Always an extra: every page has buttons for the same.
 *
 * `step` changes the page; null: there is nothing in this direction, and the page springs back.
 */
export function useSwipe<T extends HTMLElement>(step: (direction: Direction) => (() => void) | null) {
  // As state, not as a ref: the page may only appear once its answer is there
  const [page, ref] = useState<T | null>(null);
  const current = useRef(step);
  const moving = useRef(false);
  useEffect(() => {
    current.current = step;
  });

  /** Changes the page with the same movement as a swipe, for a tap on a day or an arrow. */
  const glide = (direction: Direction, change: () => void, from = 0) => {
    if (!page || calm() || moving.current) return change();
    moving.current = true;
    const way = window.innerWidth * 0.5;
    const out = page.animate([{ transform: `translateX(${from}px)`, opacity: 1 }, { transform: `translateX(${-direction * way}px)`, opacity: 0 }], { duration: 130, easing: 'ease-in' });
    out.finished.catch(() => undefined).then(() => {
      moving.current = false;
      flushSync(change);
      page.animate([{ transform: `translateX(${direction * way * 0.6}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2,0,0,1)' });
    });
  };
  const slide = useRef(glide);
  useEffect(() => {
    slide.current = glide;
  });

  useEffect(() => {
    if (!page) return;
    let start: { x: number; y: number; at: number; id: number } | null = null;
    let way: number | null = null;
    const down = (event: PointerEvent) => {
      // A mouse selects text; and what scrolls sideways itself keeps its own swipe
      if (event.pointerType === 'mouse' || !event.isPrimary || moving.current) return;
      start = { x: event.clientX, y: event.clientY, at: event.timeStamp, id: event.pointerId };
      way = null;
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (way === null) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) start = null;
        if (!start || Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        // From here on it is no tap on what lies under the finger
        page.setPointerCapture(event.pointerId);
      }
      way = dx;
      if (!calm()) page.style.transform = `translateX(${way * (current.current(way < 0 ? 1 : -1) ? 1 : 0.25)}px)`;
    };
    const end = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const { at } = start;
      const gone = way;
      start = null;
      way = null;
      page.style.transform = '';
      if (gone === null) return;
      const direction: Direction = gone < 0 ? 1 : -1;
      const fast = Math.abs(gone) / Math.max(1, event.timeStamp - at) > 0.4 && Math.abs(gone) > 30;
      const change = event.type === 'pointerup' && (fast || Math.abs(gone) > 80) ? current.current(direction) : null;
      if (change) slide.current(direction, change, gone);
      else if (!calm()) page.animate([{ transform: `translateX(${gone * 0.25}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,0,0,1)' });
    };
    page.addEventListener('pointerdown', down);
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerup', end);
    page.addEventListener('pointercancel', end);
    return () => {
      page.removeEventListener('pointerdown', down);
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerup', end);
      page.removeEventListener('pointercancel', end);
    };
  }, [page]);

  return { ref, glide };
}
