/** The most one expense can be, in cents (backend: schemas/areas.py) */
const MOST = 100_000_000;

/**
 * Amounts as people type them, in cents: "1.234,56", "1,234.56", "39,9" or "20 €"; null for anything else.
 * The last separator is the decimal one if no more than two digits follow it, whatever the language:
 * phones offer only one of them. Read the same way as in teilma.
 */
export function readAmount(text: string): number | null {
  const plain = text.replace(/[\s\u00a0\u202f'’]/g, '').replace(/^(?:[A-Z]{3}|\p{Sc})|(?:[A-Z]{3}|\p{Sc})$/gu, '');
  const read = (whole: string, separator: string) => new RegExp(`^(${whole})(?:${separator}(\\d{1,2}))?$`).exec(plain);
  // Points and commas are only read as thousands if there is no other way to read them
  const found = read('\\d+', '[.,]') ?? read('\\d{1,3}(?:\\.\\d{3})+', ',') ?? read('\\d{1,3}(?:,\\d{3})+', '\\.');
  if (!found) return null;
  const value = Number(found[1].replace(/[.,]/g, '')) * 100 + Number((found[2] ?? '').padEnd(2, '0'));
  return value > 0 && value <= MOST ? value : null;
}
