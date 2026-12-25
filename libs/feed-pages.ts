/**
 * Flattening paged feed responses into one list of rows.
 *
 * `/feed` pages by offset, so a post published while someone is scrolling
 * shifts everything down and the next page repeats what the previous one
 * already returned. Measured against production: three pages of 100 came back
 * with 306 posts and 301 distinct ids.
 *
 * The list key used to fold the page and index into itself (`-p2-i7`), which
 * made both copies of a repeated post unique and so rendered them both. A
 * reader saw the same post twice — most visibly for whoever had posted most
 * recently, because their post is the one crossing the page boundary.
 *
 * First copy wins: it holds the earlier page's position, which is where the
 * reader has already scrolled past it.
 */
export interface FeedPage {
  result?: unknown[] | null;
  pagination?: { hasMore?: boolean };
}

/** Honor the server's cursor even when moderation leaves a short page. */
export function nextFeedPage(page: FeedPage, pageNumber: number, pageSize: number): number | undefined {
  if (page.pagination?.hasMore === true) return pageNumber + 1;
  if (page.pagination?.hasMore === false) return undefined;
  return (page.result?.length ?? 0) >= pageSize ? pageNumber + 1 : undefined;
}

/**
 * The rows of a landed page that the list does not hold yet. Somebody new at
 * the top moves everyone down a place, so a page can start with rows already
 * on screen.
 */
export function newRows<T>(rows: readonly T[], landed: readonly T[], keyOf: (row: T) => string | number): T[] {
  const seen = new Set(rows.map(keyOf));
  return landed.filter((row) => {
    const key = keyOf(row);
    return !seen.has(key) && !!seen.add(key);
  });
}

/**
 * Row wrappers, keyed on the raw row they wrap. The list runs every row through
 * here again whenever any cached page changes (the live-count poll patches a
 * handful of rows every ten seconds), and a fresh `{ ...it }` per row handed
 * every mounted card a new `item` — so all of them re-rendered, players and
 * caption regexes included, for a count change on one. A raw row that has not
 * changed keeps the wrapper it already had, and memo'd cards bail out.
 */
const wrappers = new WeakMap<object, { key: string; row: unknown }>();

export function flattenFeedPages<T>(
  pages: FeedPage[],
  isDeleted: (id: string | number) => boolean,
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];

  appendFeedPages(pages, 0, seen, out, isDeleted);
  return out;
}

/** One reader per feed and deletion revision. Earlier pages are immutable in the query cache. */
export function createFeedPageReader<T>(isDeleted: (id: string | number) => boolean) {
  let previous: FeedPage[] = [];
  let rows: T[] = [];
  let seen = new Set<string>();
  return (pages: FeedPage[]): T[] => {
    const append = previous.length <= pages.length && previous.every((page, i) => page === pages[i]);
    if (append && previous.length === pages.length) return rows;
    const start = append ? previous.length : 0;
    if (!append) seen = new Set();
    const next = append ? rows.slice() : [];
    appendFeedPages(pages, start, seen, next, isDeleted);
    previous = pages;
    rows = next;
    return rows;
  };
}

function appendFeedPages<T>(
  pages: FeedPage[], start: number, seen: Set<string>, out: T[],
  isDeleted: (id: string | number) => boolean,
): void {
  for (let pageNum = start; pageNum < pages.length; pageNum++) {
    const res = pages[pageNum];
    (res?.result || []).forEach((raw, idx) => {
      const it = raw as any;
      // Live rows carry no tokenId; the stream id is what repeats across pages.
      const id = it?.tokenId ?? it?.id ?? it?.stream?.tokenId ?? it?.streamKey ?? it?.stream?.id;

      if (id != null) {
        const key = String(id);
        if (seen.has(key)) return;
        seen.add(key);
        if (isDeleted(id)) return;
      }

      const base =
        it?.tokenId ||
        it?.id ||
        it?.nftId ||
        it?.streamKey ||
        it?.stream?.id ||
        it?.stream?.streamKey ||
        `auto`;
      const created = it?.createdAt || it?.stream?.createdAt || it?.created_at || `nocreated`;
      const listKey = `${base}-${created}-p${pageNum}-i${idx}`;
      if (it && typeof it === "object") {
        const cached = wrappers.get(it);
        if (cached && cached.key === listKey) {
          out.push(cached.row as T);
          return;
        }
        const row = { ...it, __listKey: listKey };
        wrappers.set(it, { key: listKey, row });
        out.push(row as T);
        return;
      }
      out.push({ ...it, __listKey: listKey } as T);
    });
  }
}
