/**
 * More than one video in a post (Requests 2c202fb9): a video carousel.
 *
 * The first video is the post's own and keeps everything it had (draft upload,
 * trim, edits, cover). Up to three more ride along: each goes up first as a
 * hidden slide post (`videoSlide`), then the post names them in `videoSet`, in
 * the order they show. The server gives every slide the post's audience and gates.
 */
export const MAX_VIDEO_SET_EXTRAS = 3;

/** The ids the server returned, read defensively: a slide that did not post is skipped. */
export function videoSetIds(tokenIds: ReadonlyArray<unknown>): number[] {
  const ids: number[] = [];
  for (const raw of tokenIds) {
    const id = Number(raw);
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, MAX_VIDEO_SET_EXTRAS);
}

/** Move one extra video left (-1) or right (+1). Out of range leaves the list as it is. */
export function moveExtra<T>(list: T[], index: number, step: -1 | 1): T[] {
  const to = index + step;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** A post's other videos, as the server sends them: tokenIds, in swipe order. */
export function postVideoSet(post: unknown): number[] {
  const set = (post as { videoSet?: unknown } | null | undefined)?.videoSet;
  return Array.isArray(set) ? videoSetIds(set) : [];
}
