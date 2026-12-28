import type { ShoppingLine } from './areaTypes';
import { intlLocale, type Language } from './format';

/** A line of kochma's shopping list in words: the same rules as there (its lib/fraction.ts and lib/recipes.ts). */

interface Fraction {
  n: number;
  d: number;
}

const GLYPHS: Record<string, string> = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' };

function parse(text: string | null): Fraction | null {
  const match = /^(\d+)(?:\/(\d+))?$/.exec(text ?? '');
  const d = Number(match?.[2] ?? 1);
  return match && d > 0 ? { n: Number(match[1]), d } : null;
}

const plainNumber = (value: number, digits: number, lang: Language) => new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: digits, useGrouping: false }).format(value);

/** For reading: "200", "1 ½", "12,5". */
function shown({ n, d }: Fraction, lang: Language): string {
  const value = n / d;
  const whole = Math.floor(value);
  const glyph = GLYPHS[`${n - whole * d}/${d}`];
  if (glyph && whole < 10) return whole ? `${whole}\u202f${glyph}` : glyph;
  return plainNumber(value, value >= 100 ? 0 : value >= 10 ? 1 : 2, lang);
}

/** For a text field, in a form kochma reads back as the same amount: "200", "1 1/2", "1,25". */
function written({ n, d }: Fraction, lang: Language): string {
  if (d === 1) return String(n);
  const whole = Math.floor(n / d);
  if ([2, 3, 4, 8].includes(d)) return `${whole ? `${whole} ` : ''}${n - whole * d}/${d}`;
  const text = plainNumber(n / d, 4, lang);
  return Number(text.replace(',', '.')) * d === n ? text : `${n}/${d}`;
}

const unitOf = ({ unit }: ShoppingLine, amount: Fraction | null) => (unit && (unit.plural && amount && amount.n > amount.d ? unit.plural : unit.name));

/** "Apfel" for one, "Äpfel" for three and for 500 g; without an amount the name as it was first written. */
export function lineName(line: ShoppingLine): string {
  const amount = parse(line.amount);
  const { name, singular, plural } = line.product;
  if (!amount || !singular || !plural) return name;
  return !line.unit && amount.n <= amount.d ? singular : plural;
}

/** "200 g", "1 ½ EL", "" */
export function lineAmount(line: ShoppingLine, lang: Language): string {
  const amount = parse(line.amount);
  return amount ? [shown(amount, lang), unitOf(line, amount)].filter(Boolean).join(' ') : '';
}

/** The whole line as it is typed: "200 g Mehl, gesiebt". */
export function lineText(line: ShoppingLine, lang: Language): string {
  const amount = parse(line.amount);
  const head = [amount && written(amount, lang), unitOf(line, amount), lineName(line)].filter(Boolean).join(' ');
  return line.note ? `${head}, ${line.note}` : head;
}
