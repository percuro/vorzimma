import type { Workout } from '../lib/types';

/**
 * Where everything stands in the galaxy: a spiral with one turn a year, January at the top, the oldest
 * inside and today at the rim. Only numbers here; painter.ts draws them, galaxy.ts turns them.
 */

export type Quat = [number, number, number, number];

const DAY = 86_400_000;
const YEAR = 365.25 * DAY;
/** With less than this behind them the workouts lie at the rim, and the arms inside stay empty. */
const SHORTEST = 2 * YEAR;

/** From blue to red; 0 is a workout without a heart rate, which stays grey. */
export const LEVEL_COLOURS = ['#77746f', '#86a5ee', '#dfe6f5', '#ffd873', '#ff9440', '#f4432c'];
export const SPORT_ORDER = ['bike', 'run', 'swim', 'strength', 'other'] as const;

export interface Star {
  workout: Workout;
  /** Noon of its day */
  at: number;
  year: number;
  sport: number;
  /** 0 without a heart rate, else the intensity + 1 */
  level: number;
  size: number;
  x: number;
  y: number;
  z: number;
}

export interface Space {
  stars: Star[];
  start: number;
  end: number;
}

/** The same numbers for the same seed, so that every star stands where it stood yesterday. */
export function dice(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Around 0, seldom beyond 1. */
export const bell = (roll: () => number) => (roll() + roll() + roll() + roll() - 2) / 1.15;

export const noon = (day: string) => Date.parse(`${day.slice(0, 10)}T12:00:00Z`);

/** The direction of a moment: January at the top, then clockwise. */
export function angleOf(at: number): number {
  const year = new Date(at).getUTCFullYear();
  const first = Date.UTC(year, 0, 1);
  return ((at - first) / (Date.UTC(year + 1, 0, 1) - first)) * 2 * Math.PI - Math.PI / 2;
}

/** How far out a moment is, from 0 (the first) to 1 (today). */
export const shareOf = ({ start, end }: Pick<Space, 'start' | 'end'>, at: number) => (at - start) / (end - start);
export const radiusOf = (share: number) => 0.15 + 0.85 * share;

/** The more years, the closer their arms, and the less a star may stray from its own. */
export const tightness = ({ start, end }: Pick<Space, 'start' | 'end'>) => Math.min(1, (5 * YEAR) / (end - start));

/** `workouts`: oldest first, as the server sends them. */
export function spaceOf(workouts: Workout[], today: string): Space {
  const last = workouts.at(-1);
  const end = Math.max(noon(today), last ? noon(last.date) : 0);
  const start = Math.min(end - SHORTEST, workouts.length > 0 ? noon(workouts[0].date) : end);
  const span = { start, end };
  const tight = tightness(span);
  const stars = workouts.map((workout): Star => {
    const roll = dice(workout.id * 7919);
    const at = noon(workout.date);
    const radius = radiusOf(shareOf(span, at)) + bell(roll) * 0.058 * tight;
    const angle = angleOf(at) + bell(roll) * 0.05;
    return {
      workout,
      at,
      year: new Date(at).getUTCFullYear(),
      sport: SPORT_ORDER.indexOf(workout.sport),
      level: workout.intensity === null ? 0 : workout.intensity + 1,
      size: 0.55 + Math.min(workout.minutes / 60, 8) ** 0.75 * 0.62,
      x: radius * Math.cos(angle),
      y: radius * Math.sin(angle),
      // Thick in the old middle, thin outside
      z: bell(roll) * (0.035 + 0.13 * Math.exp(-radius * 3.2)),
    };
  });
  return { stars, ...span };
}

/* ---------- What is shown ---------- */

/** -1 and 0: all of them. */
export interface Filter {
  sport: number;
  year: number;
  level: number;
}

export const ALL: Filter = { sport: -1, year: 0, level: -1 };

export const isShown = (star: Star, filter: Filter, until = Infinity) =>
  star.at <= until && (filter.sport < 0 || star.sport === filter.sport) && (!filter.year || star.year === filter.year) && (filter.level < 0 || star.level === filter.level);

/* ---------- Turning ---------- */

export const multiply = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

export const around = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
};

export const normal = (q: Quat): Quat => {
  const length = Math.hypot(...q);
  return q.map((value) => value / length) as Quat;
};

/** From one position to another on the shortest way. */
export function between(a: Quat, b: Quat, share: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const to = dot < 0 ? (b.map((value) => -value) as Quat) : b;
  dot = Math.abs(dot);
  if (dot > 0.9995) return normal(a.map((value, i) => value + (to[i] - value) * share) as Quat);
  const angle = Math.acos(dot);
  const [from, there] = [Math.sin((1 - share) * angle) / Math.sin(angle), Math.sin(share * angle) / Math.sin(angle)];
  return a.map((value, i) => value * from + to[i] * there) as Quat;
}

/** Row by row. */
export const matrix = ([x, y, z, w]: Quat) => [
  1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
  2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
];

/** Screen axes: x to the right, y down, z towards you. A positive tilt brings the lower edge closer. */
const look = (tilt: number, roll: number) => multiply(around(0, 0, 1, roll), around(1, 0, 0, tilt));
export const VIEWS = [look(1.13, -0.2), look(0, 0), look(1.47, -0.14)];
export const TILE_VIEW = look(1.18, -0.24);
export const FROM_THE_EDGE = look(1.62, -0.75);

/* ---------- From space to the screen ---------- */

export interface View {
  width: number;
  height: number;
  /** What covers the picture above and below: its middle is the middle of the rest */
  top: number;
  bottom: number;
  x: number;
  y: number;
  zoom: number;
  turn: Quat;
}

export const CAMERA = 3.4;
export const baseOf = ({ width, height, top, bottom }: View) => Math.min(width * (width < height ? 0.5 : 0.44), (height - top - bottom) * 0.5, 460);
export const centreOf = ({ width, height, top, bottom, x, y }: View) => [width / 2 + x, top + (height - top - bottom) / 2 + y] as const;
/** Stars grow with the zoom, but slower than the space between them. */
export const growth = ({ zoom, width }: View) => zoom ** 0.68 * (width < 500 ? 1 : 1.3);

/** Where a point is on the screen, and how much nearer (more than 1) or farther than the middle. */
export function place(view: View, { x, y, z }: { x: number; y: number; z: number }) {
  const m = matrix(view.turn);
  const near = CAMERA / (CAMERA - (m[6] * x + m[7] * y + m[8] * z));
  const scale = baseOf(view) * view.zoom * near;
  const [middleX, middleY] = centreOf(view);
  return { x: middleX + (m[0] * x + m[1] * y + m[2] * z) * scale, y: middleY + (m[3] * x + m[4] * y + m[5] * z) * scale, near };
}

/** The star under a finger, which is broader than a star. */
export function starAt(stars: Star[], view: View, filter: Filter, until: number, x: number, y: number): Star | null {
  let best: Star | null = null;
  let least = 26;
  for (const star of stars) {
    if (!isShown(star, filter, until)) continue;
    const spot = place(view, star);
    const away = Math.hypot(spot.x - x, spot.y - y) - star.size * growth(view) * spot.near - spot.near * 2;
    if (away < least) [least, best] = [away, star];
  }
  return best;
}
