/**
 * The options of a tip sit in two rows that scroll sideways, drawn as columns
 * of two. This puts them in columns so that each screenful of `across`
 * columns reads along its first row, then its second, like a page.
 */
export function tipKeyColumns<T>(items: T[], across: number): T[][] {
  const wide = Math.max(1, Math.floor(across));
  const columns: T[][] = [];
  for (let start = 0; start < items.length; start += wide * 2) {
    const held = items.slice(start, start + wide * 2);
    const top = Math.min(wide, Math.ceil(held.length / 2));
    for (let column = 0; column < top; column++) {
      const pair = [held[column]];
      if (top + column < held.length) pair.push(held[top + column]);
      columns.push(pair);
    }
  }
  return columns;
}
