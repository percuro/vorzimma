import { useEffect, useMemo, useRef } from 'react';
import { useWorkouts } from '../hooks/useWorkouts';
import { today } from './day';
import { canDraw, createPainter } from './painter';
import { spaceOf, TILE_VIEW } from './space';
import '../styles/galaxy.css';

const SMALLER = 2.2;

/**
 * The galaxy small, behind the tile and on the way to it: drawn once and then a still picture, so that
 * the page people open many times a day does not keep the graphics chip busy. Decoration only.
 */
export function MiniSky() {
  const ref = useRef<HTMLCanvasElement>(null);
  const workouts = useWorkouts().workouts.data?.source?.workouts;
  const space = useMemo(() => (workouts && workouts.length > 0 && canDraw() ? spaceOf(workouts, today()) : null), [workouts]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !space) return;
    const draw = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      const density = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(width * density), Math.round(height * density)];
      if (width === 0 || height === 0 || (canvas.width === w && canvas.height === h)) return;
      // The chip draws elsewhere and is let go at once; what stays is an ordinary picture
      const sheet = document.createElement('canvas');
      [sheet.width, sheet.height] = [w, h];
      const painter = createPainter(sheet, space);
      if (!painter) return;
      // Drawn as if it were larger: stars of a whole screen would run into each other here
      const [wide, high] = [width * SMALLER, height * SMALLER];
      painter.paint({ view: { width: wide, height: high, top: 0, bottom: 0, x: wide * 0.18, y: high * 0.02, zoom: 1.6, turn: TILE_VIEW } });
      [canvas.width, canvas.height] = [w, h];
      canvas.getContext('2d')?.drawImage(sheet, 0, 0);
      canvas.dataset.drawn = 'yes';
      painter.dispose();
      sheet.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      // The next one is of other workouts
      canvas.width = 0;
    };
  }, [space]);
  return space && <canvas ref={ref} className="mini-sky" aria-hidden="true" />;
}
