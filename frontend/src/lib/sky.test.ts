import { expect, it } from 'vitest';
import { skyAt } from './sky';

it('knows the sky of every hour', () => {
  expect([0, 4, 5, 10, 11, 16, 17, 20, 21, 23].map(skyAt)).toEqual(['night', 'night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night']);
});
