/*
 * The pictures behind Today, one of which each account chooses. They are drawn here and not photographed:
 * three to five layers in the tones of the hour (light.css), always the same ones, from fixed seeds.
 * The words of Today stand on the tones r2 and r3, never on the bare sky: see `COVERED`.
 */
import type { Backdrop } from './types';

export const BACKDROPS: Backdrop[] = ['mountains', 'lake', 'forest', 'dunes', 'city', 'sky'];

/** The canvas of a layer; a phone sees the 490 in the middle, a wide window all of it */
export const WIDE = 3200;
export const HIGH = 420;
/** From here down the words of Today can stand: every picture is closed by then */
export const COVERED = 150;

/** r1 (far) to r3 (near) and the ground are the tones of the hour; the others are laid over them */
export type Tone = 'r1' | 'r2' | 'r3' | 'ground' | 'shade' | 'water' | 'glint' | 'lamp' | 'cloud';

export interface Shape {
  tone: Tone;
  path: string;
  /** Mirrored in the water whose edge is at this height */
  mirror?: number;
}

export interface Layer {
  /** How far it stays behind while the page scrolls: the far ones the most */
  lag: number;
  shapes: Shape[];
}

type Random = () => number;
type Point = [number, number];

/** Always the same numbers for the same seed */
export function dice(seed: number): Random {
  let last = seed;
  return () => (last = (last * 16807) % 2147483647) / 2147483647;
}

const at = ([x, y]: Point) => `${x.toFixed(0)} ${y.toFixed(1)}`;
/** The outline from left to right, closed below at `floor` */
const closed = (line: Point[], floor = 720) => `M0 ${floor}L${line.map(at).join('L')}L${WIDE} ${floor}Z`;

/** A line that gets rougher in ever smaller steps (midpoint displacement) */
function rough(random: Random, level: number, height: number, roughness: number, parts = 8, points = 380): Point[] {
  let line = Array.from({ length: parts + 1 }, (_, index) => level + height * (index % 2 ? -0.45 + random() * 0.15 : random() * 0.25));
  for (let step = height; line.length < points; step *= roughness) {
    line = line.flatMap((y, index) => (index === line.length - 1 ? [y] : [y, (y + line[index + 1]) / 2 + (random() - 0.5) * step]));
  }
  return line.map((y, index) => [(index / (line.length - 1)) * WIDE, y]);
}

/** The height of a line at x */
function heightAt(line: Point[], x: number): number {
  const index = Math.min(line.length - 2, Math.floor((x / WIDE) * (line.length - 1)));
  const [[x1, y1], [x2, y2]] = [line[index], line[index + 1]];
  return y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
}

const ridge = (random: Random, tone: Tone, lag: number, level: number, height: number, roughness: number): Layer => ({ lag, shapes: [{ tone, path: closed(rough(random, level, height, roughness)) }] });
const meadow = (random: Random, level: number) => ridge(random, 'ground', 0, level, 26, 0.42);

function mountains(): Layer[] {
  const random = dice(23);
  return [ridge(random, 'r1', 0.42, 84, 104, 0.5), ridge(random, 'r2', 0.3, 122, 74, 0.47), ridge(random, 'r3', 0.17, 176, 66, 0.46), ridge(random, 'ground', 0, 214, 34, 0.5)];
}

function lake(): Layer[] {
  const random = dice(41);
  const shore = 206;
  const far = closed(rough(random, 88, 96, 0.48), shore);
  const near = closed(rough(random, 122, 66, 0.46), shore);
  // The other shore: low, with trees on it, so that the water gets its breadth
  const bank = closed(rough(random, 192, 15, 0.72, 16, 700), shore);
  // Light on the water, in short strokes that get broader towards the eye
  const glints = Array.from({ length: 90 }, () => {
    const depth = random() ** 1.4;
    const [x, y, half] = [random() * WIDE, shore + 5 + depth * 92, 9 + random() * 20 + depth * 34];
    const thick = 0.8 + depth * 1.5;
    return `M${at([x - half, y])}Q${at([x, y - thick])} ${at([x + half, y])}Q${at([x, y + thick])} ${at([x - half, y])}Z`;
  });
  return [
    // One piece: a mountain and its image do not part while the page scrolls
    {
      lag: 0.24,
      shapes: [
        { tone: 'r1', path: far },
        { tone: 'r2', path: near },
        { tone: 'shade', path: bank },
        { tone: 'water', path: `M0 ${shore}H${WIDE}V720H0Z` },
        { tone: 'r2', path: near, mirror: shore },
        { tone: 'shade', path: bank, mirror: shore },
        { tone: 'glint', path: glints.join('') },
      ],
    },
    { lag: 0, shapes: [{ tone: 'ground', path: closed(rough(random, 330, 30, 0.45)) }] },
  ];
}

/** A wood along a line: firs, no two alike, close enough that only their tops stand out */
function firs(random: Random, ground: Point[], [least, most]: [number, number], tiers: number): string {
  // Where the wood is high and where it is low, so that its edge is not a comb
  const crown = rough(random, 0.55, 0.8, 0.52, 18, 140);
  let trees = '';
  for (let x = -20; x < WIDE; ) {
    const tall = least + (most - least) * Math.min(1, Math.max(0, heightAt(crown, Math.max(0, x)) * 0.7 + random() * 0.45));
    const half = tall * (0.2 + random() * 0.07);
    const foot = heightAt(ground, Math.max(0, x)) + tall * 0.25;
    const side = (sign: 1 | -1) =>
      Array.from({ length: tiers }, (_, tier): Point[] => {
        const [low, high] = [tier / tiers, (tier + 1) / tiers];
        const reach = half * (1 - low) * (0.8 + random() * 0.35);
        return [
          [x + sign * reach, foot - tall * (low * 0.94) + random() * 2],
          [x + sign * reach * 0.5, foot - tall * high * 0.93],
        ];
      }).flat();
    trees += `M${[...side(-1), [x + (random() - 0.5) * 2, foot - tall * 1.08] as Point, ...side(1).reverse()].map(at).join('L')}Z`;
    x += half * (0.55 + random() * 0.75) + (tiers > 1 && random() < 0.05 ? tall * 0.8 : 0);
  }
  return trees + closed(ground);
}

function forest(): Layer[] {
  const random = dice(67);
  const [behind, before] = [rough(random, 124, 30, 0.42), rough(random, 222, 40, 0.42)];
  return [
    ridge(random, 'r1', 0.42, 74, 66, 0.44),
    { lag: 0.3, shapes: [{ tone: 'r2', path: firs(random, behind, [14, 34], 1) }] },
    { lag: 0.17, shapes: [{ tone: 'r3', path: firs(random, before, [30, 84], 3) }] },
    meadow(random, 268),
  ];
}

/** Dunes as the wind leaves them: a long back, a sharp crest, and the steep side in the shade */
function dunes(random: Random, tone: Tone, lag: number, level: number, height: number, length: number): Layer {
  let [x, y] = [-length * random(), level + height * 0.3];
  let back = `M${at([x, 720])}L${at([x, y])}`;
  let shade = '';
  while (x < WIDE) {
    const [run, rise] = [length * (0.75 + random() * 0.6), height * (0.7 + random() * 0.5)];
    const crest: Point = [x + run * 0.68, level - rise * 0.5];
    const foot: Point = [x + run, level + height * (0.1 + random() * 0.35)];
    const lee = `C${at([crest[0] + run * 0.05, crest[1] + rise * 0.3])} ${at([crest[0] + run * 0.14, foot[1] - rise * 0.08])} ${at(foot)}`;
    back += `C${at([x + run * 0.26, y - rise * 0.12])} ${at([crest[0] - run * 0.24, crest[1] + rise * 0.02])} ${at(crest)}${lee}`;
    // The crest runs on towards the eye in a long bend and dies out
    const end: Point = [crest[0] + run * 0.1, 460];
    shade += `M${at(crest)}${lee}L${at([foot[0] + run * 0.1, 460])}L${at(end)}C${at([crest[0] + run * 0.2, crest[1] + rise * 1.5])} ${at([crest[0] - run * 0.16, crest[1] + rise * 0.9])} ${at(crest)}Z`;
    [x, y] = foot;
  }
  return { lag, shapes: [{ tone, path: `${back}L${at([x, 720])}Z` }, { tone: 'shade', path: shade }] };
}

function desert(): Layer[] {
  const random = dice(5);
  return [dunes(random, 'r1', 0.42, 84, 44, 620), dunes(random, 'r2', 0.3, 124, 54, 860), dunes(random, 'r3', 0.17, 192, 70, 1150), meadow(random, 262)];
}

/** Where the words of Today stand: no light behind them */
const words = (x: number, y: number) => Math.abs(x - WIDE / 2) < (y < 225 ? 200 : 270);

/** Roofs along a street; `lamps` gets the windows in which light is on */
function houses(random: Random, foot: number, [least, most]: [number, number], [narrow, broad]: [number, number], lamps?: string[]): Point[] {
  const line: Point[] = [[0, foot]];
  for (let x = 0; x < WIDE; ) {
    const [width, wall, roof] = [narrow + random() * (broad - narrow), least + random() * (most - least), random()];
    const [eaves, pitch] = [foot - wall, width * (0.28 + random() * 0.24)];
    line.push([x, eaves]);
    if (roof < 0.44) line.push([x + width / 2, eaves - pitch]);
    else if (roof < 0.72) line.push([x + width * 0.2, eaves - pitch * 0.8], [x + width * 0.8, eaves - pitch * 0.8]);
    else if (roof < 0.86) line.push([x + width * 0.62, eaves - pitch * 0.9], [x + width * 0.62, eaves]);
    if (roof >= 0.44 && roof < 0.72 && random() < 0.7) {
      const chimney = x + width * (0.3 + random() * 0.3);
      const top = eaves - pitch * 0.8;
      line.splice(-1, 0, [chimney, top], [chimney, top - 9], [chimney + 6, top - 9], [chimney + 6, top]);
    }
    line.push([x + width, eaves]);
    for (let row = eaves + 9; lamps && row < foot - 14; row += 17)
      for (let column = x + 8; column < x + width - 11; column += 13)
        if (random() < 0.09 && !words(column, row)) lamps.push(`M${column.toFixed(0)} ${row.toFixed(0)}h5v8h-5z`);
    x += width;
  }
  return [...line, [WIDE, foot]];
}

/** A church tower with its onion, as they stand in every town here */
const tower = (x: number, foot: number, high: number) => {
  const top = foot - high;
  return `M${x - 11} ${foot}V${top}H${x - 13}V${top - 4}H${x - 9}C${x - 16} ${top - 16} ${x - 5} ${top - 21} ${x - 3} ${top - 29}V${top - 36}C${x - 7} ${top - 42} ${x - 1} ${top - 45} ${x - 0.6} ${top - 64}H${x + 0.6}C${x + 1} ${top - 45} ${x + 7} ${top - 42} ${x + 3} ${top - 36}V${top - 29}C${x + 5} ${top - 21} ${x + 16} ${top - 16} ${x + 9} ${top - 4}H${x + 13}V${top}H${x + 11}V${foot}Z`;
};

function city(): Layer[] {
  const random = dice(97);
  const lamps: string[] = [];
  return [
    ridge(random, 'r1', 0.42, 78, 58, 0.44),
    { lag: 0.3, shapes: [{ tone: 'r2', path: closed(houses(random, 190, [46, 74], [26, 58])) + tower(1716, 190, 104) + tower(760, 190, 90) + tower(2440, 190, 96) }] },
    { lag: 0.17, shapes: [{ tone: 'r3', path: closed(houses(random, 300, [44, 100], [46, 92], lamps)) }, { tone: 'lamp', path: lamps.join('') }] },
    meadow(random, 300),
  ];
}

/** Nothing but the sky: a few long thin clouds in it, none behind the words */
function sky(): Layer[] {
  const random = dice(31);
  const clouds = (count: number, from: number, to: number) =>
    Array.from({ length: count }, (_, index) => {
      const [x, y, half, thick] = [((index + random()) / count) * WIDE, from + random() * (to - from), 130 + random() * 260, 5 + random() * 9];
      if (y > 60 && Math.abs(x - WIDE / 2) < half + 210) return '';
      return `M${at([x - half, y])}C${at([x - half * 0.4, y - thick * 0.6])} ${at([x - half * 0.2, y - thick * 1.6])} ${at([x + half * 0.1, y - thick])}S${at([x + half * 0.7, y - thick * 0.4])} ${at([x + half, y])}C${at([x + half * 0.5, y + thick * 0.5])} ${at([x - half * 0.5, y + thick * 0.5])} ${at([x - half, y])}Z`;
    }).join('');
  return [
    { lag: 0.42, shapes: [{ tone: 'cloud', path: clouds(11, 16, 90) }] },
    { lag: 0.24, shapes: [{ tone: 'cloud', path: clouds(8, 110, 220) }] },
  ];
}

const DRAW: Record<Backdrop, () => Layer[]> = { mountains, lake, forest, dunes: desert, city, sky };
const drawn = new Map<Backdrop, Layer[]>();

/** The layers of a picture from far to near; drawn once */
export function scene(backdrop: Backdrop): Layer[] {
  const layers = drawn.get(backdrop) ?? (DRAW[backdrop] ?? mountains)();
  drawn.set(backdrop, layers);
  return layers;
}

/** The stars of the evening and the night, over every picture */
export const STARS = (() => {
  const random = dice(11);
  return Array.from({ length: 130 }, () => ({
    x: Math.round(random() * 800),
    y: Math.round(random() * 340),
    r: Number((0.35 + random() * 0.65).toFixed(2)),
    light: Number((0.3 + random() * 0.6).toFixed(2)),
  }));
})();
