// Prefer an author outside the last three cards, falling back to the
// least recent one when the pool is small. Keep ties in original order.
// Fixed windows bound the work and keep completed windows stable on append.
export function spaceHomeAuthors<T>(items: T[], identify: (item: T) => unknown): T[] {
  const result: T[] = [];
  const recent: string[] = [];
  const windowSize = 20;
  for (let start = 0; start < items.length; start += windowSize) {
    const pending = items.slice(start, start + windowSize).map(item => ({
      item,
      author: String(identify(item) ?? "").trim().toLowerCase(),
    }));
    while (pending.length) {
      let pick = 0;
      let best = Infinity;
      for (let i = 0; i < pending.length; i++) {
        const author = pending[i].author;
        const last = author ? recent.lastIndexOf(author) : -1;
        if (last < best) {
          best = last;
          pick = i;
          if (last === -1) break;
        }
      }
      const [{ item, author }] = pending.splice(pick, 1);
      result.push(item);
      recent.push(author);
      if (recent.length > 3) recent.shift();
    }
  }
  return result;
}
