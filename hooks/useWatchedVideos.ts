/**
 * Videos this account has already played.
 *
 * Feeds show a video you finished last night exactly as they show one you have
 * never opened. This is the set that lets them stop doing that — the same
 * watch history My Library already reads, used as a filter rather than a list.
 *
 * Videos only. A watch record is written on a *unique view*, and what counts as
 * a view differs by card: a video needs real playback, while an image or text
 * post only has to sit on screen. Hiding on the second signal would quietly
 * delete half the feed for scrolling past it, so the history is asked for
 * `postType=video` and nothing else is ever hidden.
 *
 * Fetched when a watched marker or the hide-watched preference needs it.
 * All cards share the same per-account query cache.
 *
 * @module hooks/useWatchedVideos
 */

import { useQuery } from "@tanstack/react-query";
import { getWatchHistory } from "../services/user.service";
import { useAppPrefs } from "./useAppPrefs";
import { useAuthState, useUser } from "../context/AuthContext";

/** The last 300 videos played. Deeper than a reader scrolls in a sitting. */
const HISTORY_DEPTH = 300;

/** How long the set stays good before another open refetches it. */
const STALE_MS = 5 * 60 * 1000;

const EMPTY: ReadonlySet<string> = new Set<string>();

// Query data is persisted as JSON. Keep arrays in the cache and build the Set
// only for observers; a persisted Set comes back as {} without .has().
// Every video card on screen observes this query. One Set per cached array,
// shared by all of them, instead of each card building its own 300 entries.
const setsByIds = new WeakMap<string[], ReadonlySet<string>>();
const selectWatchedIds = (ids: string[]): ReadonlySet<string> => {
  if (!Array.isArray(ids)) return EMPTY;
  let set = setsByIds.get(ids);
  if (!set) {
    set = new Set(ids);
    setsByIds.set(ids, set);
  }
  return set;
};

/** Shared per-account cache: card markers and the filter reuse one request. */
export function useWatchedVideoIds(showMarker = false): { watchedIds: ReadonlySet<string>; hideWatched: boolean } {
  const { hideWatched } = useAppPrefs();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const address = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const { data } = useQuery({
    // Version 2 skips the Set-shaped entries already saved by older bundles.
    queryKey: ["watched-video-ids", address, 2],
    enabled: isSignedIn && !!address && (hideWatched || showMarker),
    queryFn: async () => {
      // Post numbers only, in one call: the markers need nothing else.
      const res = await getWatchHistory({ page: 0, unit: HISTORY_DEPTH, postType: "video", fields: "ids" });
      const ids = new Set<string>();
      (res?.result ?? []).forEach((item: any) => {
        if (item?.tokenId !== undefined && item?.tokenId !== null) ids.add(String(item.tokenId));
      });
      return Array.from(ids);
    },
    select: selectWatchedIds,
    staleTime: STALE_MS,
    gcTime: 30 * 60 * 1000,
  });
  return { watchedIds: isSignedIn ? data ?? EMPTY : EMPTY, hideWatched };
}

export function useIsWatchedVideo(tokenId?: string | number): boolean {
  const { watchedIds } = useWatchedVideoIds(tokenId != null);
  return tokenId != null && watchedIds.has(String(tokenId));
}

/**
 * Drop already-played videos from a list. Returns the same array when there is
 * nothing to drop, so callers can keep it in a memo without churn.
 */
export function filterWatched<T extends { tokenId?: number | string; postType?: string }>(
  items: T[],
  watchedIds: ReadonlySet<string>,
  hideWatched: boolean,
): T[] {
  if (!hideWatched || watchedIds.size === 0 || items.length === 0) return items;
  return items.filter((item) => {
    // Only videos and shorts have a watch record worth trusting.
    if (item.postType !== "video" && item.postType !== "short") return true;
    return !watchedIds.has(String(item.tokenId));
  });
}
