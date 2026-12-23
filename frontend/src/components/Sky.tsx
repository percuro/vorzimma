import { lazy, Suspense, useEffect, useRef } from 'react';
import type { Backdrop } from '../lib/types';
import { calm } from '../lib/touch';

// Drawing a landscape is no part of the app's start: the colours of the hour stand at once
const Scene = lazy(() => import('./Scene').then((module) => ({ default: module.Scene })));

/** The sky of the hour with the picture this account has chosen, behind the top of Today. Decoration only. */
export function Sky({ backdrop }: { backdrop: Backdrop }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onScroll = () => {
      if (calm() || window.scrollY > 700) return;
      for (const layer of ref.current?.children ?? []) {
        (layer as SVGElement).style.transform = `translateY(${(window.scrollY * Number(layer.getAttribute('data-lag'))).toFixed(1)}px)`;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return <div className={`sky over-${backdrop}`} ref={ref} aria-hidden="true"><Suspense><Scene backdrop={backdrop} stars /></Suspense></div>;
}
