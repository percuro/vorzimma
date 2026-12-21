/** The sky of the hour: it lights the whole page (styles/light.css, [data-sky]). */
export type Sky = 'morning' | 'day' | 'evening' | 'night';

export function skyAt(hour: number): Sky {
  if (hour < 5 || hour >= 21) return 'night';
  return hour < 11 ? 'morning' : hour < 17 ? 'day' : 'evening';
}

/** Sets the sky on the page now, and again when the hour has changed. */
export function startSky() {
  const set = () => {
    document.documentElement.dataset.sky = skyAt(new Date().getHours());
  };
  set();
  window.setInterval(set, 5 * 60_000);
  document.addEventListener('visibilitychange', set);
}

export interface Ridge {
  path: string;
  /** Far ridges fade into the haze */
  hazy: boolean;
}

/** Four mountain ridges from midpoint displacement, always the same ones: a fixed seed. */
export function landscape(): { ridges: Ridge[]; stars: { x: number; y: number; r: number; light: number }[] } {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stars = Array.from({ length: 130 }, () => ({
    x: Math.round(random() * 800),
    y: Math.round(random() * 340),
    r: Number((0.35 + random() * 0.65).toFixed(2)),
    light: Number((0.3 + random() * 0.6).toFixed(2)),
  }));
  const ridge = (level: number, height: number, roughness: number) => {
    let line = [level, level - height * 0.4, level + height * 0.2, level - height * 0.5, level];
    for (let step = height; line.length < 200; step *= roughness) {
      line = line.flatMap((y, index) => (index === line.length - 1 ? [y] : [y, (y + line[index + 1]) / 2 + (random() - 0.5) * step]));
    }
    return `M0 720L${line.map((y, index) => `${((index / (line.length - 1)) * 1600).toFixed(0)} ${y.toFixed(1)}`).join('L')}L1600 720L0 720Z`;
  };
  const shapes: [number, number, number][] = [[92, 105, 0.5], [128, 90, 0.47], [166, 70, 0.46], [200, 34, 0.5]];
  return { stars, ridges: shapes.map((shape, index) => ({ path: ridge(...shape), hazy: index < 2 })) };
}
