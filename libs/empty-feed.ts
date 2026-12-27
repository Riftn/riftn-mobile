// The server now and then answers a feed's first page with no posts at all,
// and fills it on the next ask. A feed nobody narrowed always has posts, so an
// empty answer is asked again before the reader is told there is nothing.
const ASK_AGAIN_MS = [600, 1500, 3000];

const NARROWING = ["category", "range", "from", "to", "minter", "owner", "search", "isPPV", "isLocked", "hasBounty", "hasPlans", "earned", "followingOnly"];

/** True when the reader asked for less than the whole feed, so nothing may be the right answer. */
export function feedIsNarrowed(params?: Record<string, unknown> | null): boolean {
  return NARROWING.some((key) => !!params?.[key]);
}

/** How long until an empty first page is asked for again, or false once it is believed. */
export function emptyFeedRecheck(answers: number, narrowed: boolean): number | false {
  if (answers > ASK_AGAIN_MS.length) return false;
  return narrowed ? 3000 : ASK_AGAIN_MS[Math.max(0, answers - 1)];
}

/** Whether an empty feed is still waiting for posts rather than empty. */
export function emptyFeedPending({ answers, narrowed, fetchingMore, canTopUp }: {
  answers: number;
  narrowed: boolean;
  fetchingMore: boolean;
  /** More pages exist and the feed is still pulling them in by itself. */
  canTopUp: boolean;
}): boolean {
  return fetchingMore || canTopUp || (!narrowed && emptyFeedRecheck(answers, narrowed) !== false);
}
