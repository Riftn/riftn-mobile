/**
 * How many screens before its end a list asks for the next page.
 *
 * One hard flick covers three to five screens, further than a page takes to
 * come back. A list that waits until half a screen is left stops dead under the
 * glide and starts again when the posts land.
 */
export const PAGE_LEAD = 3;
/** Tall posts, a small page each time: Home and the feeds built like it. */
export const FEED_PAGE_LEAD = 5;

/** The most rows one request may ask for: the server stops at 100 without saying so. */
const MOST_ROWS = 60;
/** The same for small tiles, three to a row: 60 of them are one hard flick. */
export const MOST_TILES = 80;

/**
 * What to ask the server for on a list's nth page (from 0), for a list whose
 * first page holds `size` rows. The first two stay small, so it opens fast.
 * After that a page is up to four times as big: it takes the server no longer
 * to send, and a few hard flicks in a row can't outrun it.
 *
 * Each bigger page starts exactly where the one before it stopped: 10 rows, 10,
 * 20, then 40 at a time.
 */
export function growingPage(page: number, size: number, most = MOST_ROWS): { page: number; limit: number } {
  const doubled = Math.min(Math.max(page - 1, 0), size * 4 <= most ? 2 : size * 2 <= most ? 1 : 0);
  return { page: page - doubled, limit: size * 2 ** doubled };
}

/** How many of those pages a list that already has `rows` rows is made of. */
export function pagesHolding(rows: number, size: number): number {
  let pages = 1;
  for (let held = size; held < rows; pages += 1) held += growingPage(pages, size).limit;
  return pages;
}

/**
 * How many pages of `size` rows the first `pages` growing pages add up to. A
 * screen that carries on from such a list with plain pages of `size` starts
 * right after them.
 */
export function plainPagesIn(pages: number, size: number, most = MOST_ROWS): number {
  let held = 0;
  for (let page = 0; page < pages; page += 1) held += growingPage(page, size, most).limit;
  return Math.round(held / size);
}
