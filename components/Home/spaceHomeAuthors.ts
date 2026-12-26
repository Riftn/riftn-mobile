// Prefer an author outside the last three cards, falling back to the
// least recent one when the pool is small. Keep ties in original order.
// A window is one loaded page, 20 posts at most, so a post that is already on
// the page keeps its place when the next page arrives. Without `pageOf` a
// half-full window is dealt again on append, and posts jump under the reader.
export function spaceHomeAuthors<T>(
  items: T[],
  identify: (item: T) => unknown,
  pageOf?: (item: T) => unknown,
): T[] {
  const result: T[] = [];
  const recent: string[] = [];
  const windowSize = 20;
  let start = 0;
  while (start < items.length) {
    let end = Math.min(start + windowSize, items.length);
    if (pageOf) {
      const page = pageOf(items[start]);
      for (let i = start + 1; i < end; i++) {
        if (pageOf(items[i]) !== page) end = i;
      }
    }
    const pending = items.slice(start, end).map(item => ({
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
    start = end;
  }
  return result;
}
