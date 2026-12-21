import { expect, it } from 'vitest';
import { landscape, skyAt } from './sky';

it('knows the sky of every hour', () => {
  expect([0, 4, 5, 10, 11, 16, 17, 20, 21, 23].map(skyAt)).toEqual(['night', 'night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night']);
});

it('draws the same four ridges every time', () => {
  const { ridges, stars } = landscape();
  expect(ridges).toHaveLength(4);
  expect(landscape()).toEqual({ ridges, stars });
  for (const { path } of ridges) expect(path).toMatch(/^M0 720L[\d. L-]+Z$/);
});
