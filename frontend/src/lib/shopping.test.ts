import { describe, expect, it } from 'vitest';
import type { ShoppingLine } from './areaTypes';
import { lineAmount, lineName, lineText } from './shopping';

const line = (more: Partial<ShoppingLine>): ShoppingLine => ({ id: 1, product: { name: 'Mehl', singular: null, plural: null }, amount: null, unit: null, note: null, checked: false, version: 1, ...more });
const APPLES = { name: 'Äpfel', singular: 'Apfel', plural: 'Äpfel' };

describe('a line of the shopping list', () => {
  it('is only its product without an amount', () => {
    expect([lineAmount(line({}), 'de'), lineText(line({}), 'de')]).toEqual(['', 'Mehl']);
  });

  it('shows kitchen fractions and writes them so that they can be read back', () => {
    const spoons = line({ amount: '3/2', unit: { name: 'EL', plural: null }, note: 'gesiebt' });
    expect(lineAmount(spoons, 'de')).toBe('1\u202f½ EL');
    expect(lineText(spoons, 'de')).toBe('1 1/2 EL Mehl, gesiebt');
    expect(lineAmount(line({ amount: '1/3' }), 'de')).toBe('⅓');
    expect(lineAmount(line({ amount: '25/2' }), 'de')).toBe('12,5');
    expect(lineText(line({ amount: '5/4' }), 'de')).toBe('1 1/4 Mehl');
    expect(lineText(line({ amount: '7/5' }), 'en')).toBe('1.4 Mehl');
    expect(lineText(line({ amount: '10/7' }), 'de')).toBe('10/7 Mehl');
  });

  it('counts products and units', () => {
    expect(lineName(line({ product: APPLES, amount: '1' }))).toBe('Apfel');
    expect(lineName(line({ product: APPLES, amount: '3' }))).toBe('Äpfel');
    expect(lineName(line({ product: APPLES, amount: '1', unit: { name: 'kg', plural: null } }))).toBe('Äpfel');
    const cans = { name: 'Dose', plural: 'Dosen' };
    expect([lineAmount(line({ amount: '1', unit: cans }), 'de'), lineAmount(line({ amount: '2', unit: cans }), 'de')]).toEqual(['1 Dose', '2 Dosen']);
  });

  it('shows what it cannot read as nothing', () => {
    expect(lineAmount(line({ amount: '1/0' }), 'de')).toBe('');
    expect(lineAmount(line({ amount: 'viel' }), 'de')).toBe('');
  });
});
