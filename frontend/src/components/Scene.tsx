import { useId } from 'react';
import type { Backdrop } from '../lib/types';
import { HIGH, scene, STARS, WIDE, type Shape } from '../lib/scenes';

// How far the stars stay behind while the page scrolls; the layers of a picture bring their own
const STARS_LAG = 0.5;

/** The stars and the drawn layers of a picture; `from` and `width` cut a part out of it. */
export function Scene({ backdrop, stars = false, from = 0, width = WIDE }: { backdrop: Backdrop; stars?: boolean; from?: number; width?: number }) {
  const id = useId();
  return (
    <>
      {stars && (
        <svg className="stars" data-lag={STARS_LAG} viewBox="0 0 800 340" preserveAspectRatio="xMidYMid slice">
          {STARS.map((star, index) => <circle key={index} cx={star.x} cy={star.y} r={star.r} opacity={star.light} />)}
        </svg>
      )}
      {scene(backdrop).map(({ lag, shapes }, index) => (
        <svg key={index} className="layer" data-lag={lag} viewBox={`${from} 0 ${width} ${HIGH}`} preserveAspectRatio="xMidYMax slice">
          {/* The far tones fade into the haze */}
          {shapes.some(hazy) && (['r1', 'r2'] as const).map((tone) => (
            <linearGradient key={tone} id={`${id}${tone}`} className={tone} gradientUnits="userSpaceOnUse" x1="0" y1="60" x2="0" y2="560">
              <stop offset="0" className="near" />
              <stop offset="1" className="far" />
            </linearGradient>
          ))}
          {shapes.map((shape, place) => (
            <path
              key={place}
              className={shape.mirror === undefined ? shape.tone : `${shape.tone} mirror`}
              d={shape.path}
              style={hazy(shape) ? { fill: `url(#${id}${shape.tone})` } : undefined}
              transform={shape.mirror === undefined ? undefined : `matrix(1 0 0 -1 0 ${2 * shape.mirror})`}
            />
          ))}
        </svg>
      ))}
    </>
  );
}

const hazy = (shape: Shape) => shape.tone === 'r1' || shape.tone === 'r2';
