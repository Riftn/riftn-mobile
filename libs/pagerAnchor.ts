/**
 * Where the post on screen sits after the list around it changed.
 *
 * The pager is positioned by number, so taking out an earlier post (a block, a
 * delete, a changed filter) slid a different one under the viewer. When the
 * post on screen is itself gone, the one after it takes its place.
 */
export function pagerAnchor<T>(before: readonly T[], after: readonly T[], index: number, keyOf: (item: T) => string): number {
  if (!after.length) return 0;
  const shown = before[index];
  if (shown === undefined) return Math.min(index, after.length - 1);
  if (after[index] !== undefined && keyOf(after[index]) === keyOf(shown)) return index;
  const at = after.findIndex(item => keyOf(item) === keyOf(shown));
  if (at >= 0) return at;
  const left = new Set(after.map(keyOf));
  return Math.min(before.slice(0, index).filter(item => left.has(keyOf(item))).length, after.length - 1);
}
