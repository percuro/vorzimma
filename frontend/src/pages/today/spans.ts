/**
 * How many columns each tile takes so that every row is full. `sizes`: what a tile would like;
 * what is left over at the end of a row goes to its tiles, the last one first.
 */
export function spans(sizes: number[], columns: number): number[] {
  const result: number[] = [];
  let row: number[] = [];
  const close = () => {
    let left = columns - row.reduce((sum, size) => sum + size, 0);
    for (let index = row.length - 1; left > 0; index = (index || row.length) - 1, left -= 1) row[index] += 1;
    result.push(...row);
    row = [];
  };
  for (const size of sizes.map((wanted) => Math.min(wanted, columns))) {
    if (row.reduce((sum, taken) => sum + taken, size) > columns) close();
    row.push(size);
  }
  if (row.length > 0) close();
  return result;
}
