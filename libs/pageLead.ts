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
