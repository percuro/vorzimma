/** Without accents and case, as people type on a phone: "Crème brûlée" is found by "creme bru". */
export const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');

/** What contains every word typed, in any order; everything while nothing is typed. */
export function matching<T extends { title: string }>(entries: T[], typed: string): T[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  return words.length === 0 ? entries : entries.filter((entry) => words.every((word) => plain(entry.title).includes(word)));
}
