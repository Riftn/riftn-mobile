import { useEffect, useState } from "react";
import { apiClient } from "../../libs";
import { useDislikedPostsVersion } from "../../libs/disliked-posts-store";

/** Gives the vote request time to land before the recount after a dislike or undo. */
const RECOUNT_DELAY_MS = 1500;

/**
 * How many posts this account disliked, for the Dislikes tab badge. Same total
 * the tab's list pages through (`/disliked_posts` pagination), and recounted
 * when a post is disliked or undone in this session. 0 when the dislikes are
 * private to someone else (403) or the tab is not shown.
 */
export function useProfileDislikesCount(address: string | undefined, enabled: boolean, kind: "likes" | "dislikes" = "dislikes"): number {
  const [count, setCount] = useState(0);
  const version = useDislikedPostsVersion();

  useEffect(() => {
    if (!address || !enabled) {
      setCount(0);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get<{ result: unknown[]; pagination?: { totalCount?: number } }>(
          kind === "likes" ? `/liked_posts` : `/disliked_posts`,
          { params: { address: address.toLowerCase(), page: 1, limit: 1 } },
        );
        if (!cancelled) setCount(res?.pagination?.totalCount ?? res?.result?.length ?? 0);
      } catch {
        if (!cancelled) setCount(0);
      }
    }, version === 0 ? 0 : RECOUNT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [address, enabled, version, kind]);

  return count;
}

/** How many posts this account liked, for the Likes tab badge. 0 when private to someone else. */
export function useProfileLikesCount(address: string | undefined, enabled: boolean): number {
  return useProfileDislikesCount(address, enabled, "likes");
}

/**
 * Likes this account's posts got from other people: the account's `likes`
 * (updated daily, the same number the leaderboard shows). undefined when the
 * profile didn't come with one, so the tab falls back to the liked-posts count.
 */
export function likesReceivedOf(account: unknown): number | undefined {
  const likes = (account as { likes?: unknown } | null | undefined)?.likes;
  return typeof likes === "number" && Number.isFinite(likes) && likes >= 0 ? likes : undefined;
}
