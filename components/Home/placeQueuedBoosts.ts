/** Boosts after the top one: one goes in after every `spacing` posts. */
export const BOOST_SPACING = 3;

/**
 * A boost with no place yet waits for the next page. Put at the end of what is
 * loaded instead, it moved down as soon as more posts arrived and pushed the
 * posts around it off the screen. Only the true end of the feed takes the rest.
 */
export function placeQueuedBoosts<T>(posts: T[], boosts: T[], hasMore: boolean, spacing = BOOST_SPACING): T[] {
  if (!boosts.length) return posts;
  const out: T[] = [];
  let next = 0;
  posts.forEach((post, i) => {
    out.push(post);
    if ((i + 1) % spacing === 0 && next < boosts.length) out.push(boosts[next++]);
  });
  if (!hasMore) out.push(...boosts.slice(next));
  return out;
}
