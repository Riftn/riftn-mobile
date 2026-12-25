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

/**
 * What to ask the server for on a list's nth page (from 0), for a list whose
 * first page holds `size` rows. The first two stay small, so it opens fast.
 * After that a page is up to four times as big: it takes the server no longer
 * to send, and a few hard flicks in a row can't outrun it.
 *
 * Each bigger page starts exactly where the one before it stopped: 10 rows, 10,
 * 20, then 40 at a time.
 */
export function growingPage(page: number, size: number): { page: number; limit: number } {
  const most = size * 4 <= MOST_ROWS ? 4 : size * 2 <= MOST_ROWS ? 2 : 1;
  if (page < 2 || most === 1) return { page, limit: size };
  if (page === 2 || most === 2) return { page: page - 1, limit: size * 2 };
  return { page: page - 2, limit: size * 4 };
}

/** How many of those pages a list that already has `rows` rows is made of. */
export function pagesHolding(rows: number, size: number): number {
  let pages = 1;
  for (let held = size; held < rows; pages += 1) held += growingPage(pages, size).limit;
  return pages;
}
