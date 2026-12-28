import { describe, expect, it } from 'vitest';
import { readAmount } from './amount';

describe('amounts as people type them', () => {
  it.each([
    ['1.234,56', 123456], ['1,234.56', 123456], ['39,9', 3990], ['20', 2000], ['20 €', 2000], ['€ 20.50', 2050], ['CHF 1’250.50', 125050],
    ['12 EUR', 1200], ['1.234', 123400], ['1.234,5', 123450], ['0,05', 5], ['007', 700], ['1.000.000', 100_000_000],
  ])('%s', (text, cents) => expect(readAmount(text)).toBe(cents));

  it.each(['', '0', '0,00', '-5', '1,2345', '1.23.456', '1,234,56', 'zehn', '5 + 5', '1000000,01', '99999999999999'])('refuses "%s"', (text) => expect(readAmount(text)).toBeNull());
});
