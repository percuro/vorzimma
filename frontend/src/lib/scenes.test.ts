import { describe, expect, it } from 'vitest';
import { BACKDROPS, COVERED, HIGH, scene, WIDE, type Shape } from './scenes';

/** The corners of a path, straight or curved */
const points = ({ path, mirror }: Shape) =>
  [...path.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(([, x, y]) => ({ x: Number(x), y: mirror === undefined ? Number(y) : 2 * mirror - Number(y) }));

describe('the pictures behind Today', () => {
  it('has one for everything an account can choose, and each looks different', () => {
    expect(new Set(BACKDROPS.map((backdrop) => JSON.stringify(scene(backdrop)))).size).toBe(6);
  });

  for (const backdrop of BACKDROPS) {
    const layers = scene(backdrop);

    it(`${backdrop}: a few layers, the far ones stay behind the most`, () => {
      expect(layers.length).toBeGreaterThanOrEqual(2);
      expect(layers.length).toBeLessThanOrEqual(5);
      const lags = layers.map((layer) => layer.lag);
      expect(lags).toEqual([...lags].sort((a, b) => b - a));
      for (const { path } of layers.flatMap((layer) => layer.shapes)) expect(path).not.toMatch(/NaN|undefined|Infinity/);
    });

    it(`${backdrop}: small enough to draw on a phone`, () => {
      expect(layers.flatMap((layer) => layer.shapes).reduce((sum, { path }) => sum + path.length, 0)).toBeLessThan(90_000);
    });
  }

  for (const backdrop of BACKDROPS.filter((name) => name !== 'sky')) {
    it(`${backdrop}: covers the bare sky where the words stand, and ends on the ground of the page`, () => {
      const layers = scene(backdrop);
      const near = layers.flatMap((layer) => layer.shapes).find((shape) => shape.tone === 'r2')!;
      const middle = points(near).filter(({ x, y }) => Math.abs(x - WIDE / 2) < 250 && y < COVERED);
      // Closed all along: no gap broader than a fir between two high points
      const xs = middle.map(({ x }) => x).sort((a, b) => a - b);
      expect(xs.length).toBeGreaterThan(0);
      if (backdrop !== 'dunes') expect(Math.max(...xs.slice(1).map((x, index) => x - xs[index]))).toBeLessThan(120);
      const last = layers.at(-1)!;
      expect(last.shapes.at(-1)!.tone).toBe('ground');
      expect(Math.min(...points(last.shapes[0]).map(({ y }) => y))).toBeLessThan(HIGH);
    });
  }
});
