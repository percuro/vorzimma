import { expect, it } from 'vitest';
import { startGroup } from './sharing';

const group = (name: string, people: number) => ({ name, people: Array.from({ length: people }, (_, index) => ({ user_id: index, display_name: `P${index}`, me: index === 0, balance_cents: 0 })) });

it('starts with the group most people share, the first of equals', () => {
  expect(startGroup([group('Berghütte', 1), group('Zuhause', 2), group('Urlaub', 2)]).name).toBe('Zuhause');
  expect(startGroup([group('Berghütte', 1)]).name).toBe('Berghütte');
});
