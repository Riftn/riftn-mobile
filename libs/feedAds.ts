/** Sponsored posts between the posts of the home feed (web twin: HomeFeed + lib/ad-load). */

/** Posts between two ads. "Fewer ads" is picked in Settings on riftn.com and follows the account. */
export const adInterval = (adLoad: unknown) => (adLoad === "fewer" ? 16 : 8);

/**
 * New ads arrive every two minutes. One that was already seen keeps its place,
 * so nothing changes under the reader; the others make way for the new ones.
 */
export function keepSeen<T>(before: readonly T[], fresh: readonly T[], seen: (ad: T) => boolean): T[] {
  const queue = fresh.filter((ad) => !before.includes(ad));
  const kept = before.map((ad) => (seen(ad) || fresh.includes(ad) ? ad : queue.shift()));
  return [...kept, ...queue].filter((ad): ad is T => ad !== undefined);
}

/** One ad after every `every` posts, never pressed against another row that isn't a post. */
export function withAds<T extends { __synthetic?: string }, A>(rows: readonly T[], ads: readonly A[], every: number, toRow: (ad: A) => T): T[] {
  const out: T[] = [];
  let posts = 0;
  let placed = 0;
  rows.forEach((row, index) => {
    out.push(row);
    if (row.__synthetic) return;
    posts += 1;
    const next = rows[index + 1];
    if (next && !next.__synthetic && placed < ads.length && posts >= every * (placed + 1)) out.push(toRow(ads[placed++]));
  });
  return out;
}
