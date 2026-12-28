import { describe, expect, it } from 'vitest';
import { matching } from './search';

const RECIPES = ['Crème brûlée', 'Spargelcremesuppe', 'Süß-saure Linsen'].map((title) => ({ title }));
const found = (typed: string) => matching(RECIPES, typed).map((entry) => entry.title);

describe('matching', () => {
  it('shows everything while nothing is typed', () => {
    expect(found('  ')).toHaveLength(3);
  });

  it('ignores accents, case and the order of the words', () => {
    expect(found('creme')).toEqual(['Crème brûlée', 'Spargelcremesuppe']);
    expect(found('linsen suss')).toEqual(['Süß-saure Linsen']);
    expect(found('BRÛL')).toEqual(['Crème brûlée']);
  });

  it('needs every word', () => {
    expect(found('creme linsen')).toEqual([]);
  });
});
