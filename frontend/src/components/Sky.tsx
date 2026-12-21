import { useEffect, useRef, useState } from 'react';
import { landscape } from '../lib/sky';
import { calm } from '../lib/touch';

// How far each layer stays behind while the page scrolls: the far ones the most
const LAG = [0.5, 0.42, 0.3, 0.17, 0];

/** The sky of the hour over four ridges, behind the top of Today. Decoration only. */
export function Sky() {
  const [{ ridges, stars }] = useState(landscape);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onScroll = () => {
      if (calm() || window.scrollY > 700) return;
      Array.from(ref.current?.children ?? []).forEach((layer, index) => {
        (layer as SVGElement).style.transform = `translateY(${(window.scrollY * LAG[index]).toFixed(1)}px)`;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div className="sky" ref={ref} aria-hidden="true">
      <svg className="stars" viewBox="0 0 800 340" preserveAspectRatio="xMidYMid slice">
        {stars.map((star, index) => <circle key={index} cx={star.x} cy={star.y} r={star.r} opacity={star.light} />)}
      </svg>
      {ridges.map(({ path, hazy }, index) => (
        <svg key={index} className={`ridge r${index + 1}`} viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice">
          {hazy && (
            <linearGradient id={`haze-${index}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset=".08" className="near" />
              <stop offset=".8" className="far" />
            </linearGradient>
          )}
          <path d={path} fill={hazy ? `url(#haze-${index})` : undefined} />
        </svg>
      ))}
    </div>
  );
}
