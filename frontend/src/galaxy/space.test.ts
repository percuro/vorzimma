import { describe, expect, it } from 'vitest';
import type { Workout } from '../lib/types';
import { ALL, angleOf, around, between, isShown, matrix, multiply, noon, place, spaceOf, starAt, VIEWS, type View } from './space';

const workout = (id: number, date: string, more: Partial<Workout> = {}): Workout => ({ id, date, sport: 'run', minutes: 60, km: 10, intensity: 1, load: 60, ...more });
const VIEW: View = { width: 390, height: 844, top: 100, bottom: 200, x: 0, y: 0, zoom: 1, turn: VIEWS[1] };
const reach = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y);

describe('the spiral', () => {
  it('puts January at the top and goes round once a year', () => {
    expect(angleOf(Date.UTC(2026, 0, 1))).toBeCloseTo(-Math.PI / 2);
    expect(angleOf(Date.UTC(2026, 6, 2, 12))).toBeCloseTo(Math.PI / 2);
    // The leap year is longer, its December is not in the next turn
    expect(angleOf(Date.UTC(2024, 11, 31))).toBeLessThan((3 * Math.PI) / 2);
  });

  it('has the oldest inside and today at the rim', () => {
    const { stars, start, end } = spaceOf([workout(1, '2021-12-20'), workout(2, '2024-06-01'), workout(3, '2026-12-21')], '2026-12-21');
    expect([start, end]).toEqual([noon('2021-12-20'), noon('2026-12-21')]);
    expect(reach(stars[0])).toBeLessThan(0.3);
    expect(reach(stars[1])).toBeGreaterThan(reach(stars[0]));
    expect(reach(stars[2])).toBeGreaterThan(0.85);
  });

  it('lets a few weeks lie at the rim instead of across the whole disc', () => {
    const { stars } = spaceOf([workout(1, '2026-12-01'), workout(2, '2026-12-20')], '2026-12-21');
    for (const star of stars) expect(reach(star)).toBeGreaterThan(0.8);
  });

  it('keeps every star where it was when a new one comes', () => {
    const before = spaceOf([workout(1, '2021-12-20'), workout(2, '2024-06-01')], '2026-12-21').stars[1];
    const after = spaceOf([workout(1, '2021-12-20'), workout(2, '2024-06-01'), workout(3, '2026-12-21')], '2026-12-21').stars[1];
    expect(after).toEqual(before);
  });

  it('knows a workout without a heart rate, and grows with its length', () => {
    const { stars } = spaceOf([workout(1, '2026-01-01', { intensity: null, minutes: 20 }), workout(2, '2026-01-02', { intensity: 4, minutes: 180 })], '2026-12-21');
    expect(stars.map((star) => star.level)).toEqual([0, 5]);
    expect(stars[1].size).toBeGreaterThan(stars[0].size * 1.8);
  });

  it('takes no workouts and one from tomorrow', () => {
    expect(spaceOf([], '2026-12-21').stars).toEqual([]);
    expect(spaceOf([workout(1, '2026-12-22')], '2026-12-21').end).toBe(noon('2026-12-22'));
  });
});

describe('what is shown', () => {
  const [run, swim] = spaceOf([workout(1, '2025-05-01'), workout(2, '2026-05-01', { sport: 'swim', intensity: null })], '2026-12-21').stars;
  it('follows sport, year, intensity and time together', () => {
    expect([run, swim].map((star) => isShown(star, ALL))).toEqual([true, true]);
    expect([run, swim].map((star) => isShown(star, { ...ALL, sport: 1 }))).toEqual([true, false]);
    expect([run, swim].map((star) => isShown(star, { ...ALL, year: 2026 }))).toEqual([false, true]);
    expect([run, swim].map((star) => isShown(star, { ...ALL, level: 2 }))).toEqual([true, false]);
    expect([run, swim].map((star) => isShown(star, ALL, noon('2025-12-31')))).toEqual([true, false]);
  });
});

describe('turning and finding', () => {
  it('looks from above without changing anything', () => {
    expect(matrix(VIEWS[1]).map((value) => Math.round(value * 1e6) / 1e6 + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(place(VIEW, { x: 0, y: 0, z: 0 })).toEqual({ x: 195, y: 372, near: 1 });
  });

  it('two quarter turns are a half turn, and halfway there is one', () => {
    const quarter = around(0, 0, 1, Math.PI / 2);
    const half = multiply(quarter, quarter);
    half.forEach((value, i) => expect(value).toBeCloseTo(around(0, 0, 1, Math.PI)[i]));
    between(around(0, 0, 1, 0), half, 0.5).forEach((value, i) => expect(value).toBeCloseTo(quarter[i]));
  });

  it('finds the star under a finger in every view, and none in the dark', () => {
    const { stars } = spaceOf([workout(1, '2022-02-01'), workout(2, '2024-08-01')], '2026-12-21');
    for (const turn of VIEWS) {
      const view = { ...VIEW, zoom: 3, turn };
      const spot = place(view, stars[1]);
      expect(starAt(stars, view, ALL, Infinity, spot.x + 6, spot.y - 6)).toBe(stars[1]);
      expect(starAt(stars, view, ALL, noon('2023-01-01'), spot.x, spot.y)).not.toBe(stars[1]);
    }
    expect(starAt(stars, VIEW, ALL, Infinity, 5, 5)).toBeNull();
  });

  it('two thousand workouts are searched within a frame', () => {
    const { stars } = spaceOf(Array.from({ length: 2000 }, (_, i) => workout(i + 1, new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10))), '2026-12-21');
    const start = performance.now();
    for (let i = 0; i < 10; i += 1) starAt(stars, VIEW, ALL, Infinity, 200, 300);
    expect((performance.now() - start) / 10).toBeLessThan(16);
  });
});
