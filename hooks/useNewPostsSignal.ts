/**
 * useNewPostsSignal
 * =================
 * Reports how many posts newer than the ones on screen exist, so the feed can
 * offer a "N new posts" pill instead of leaving the reader on a timeline that
 * quietly went stale.
 *
 * The list query is never pulled out from under the reader — doing that
 * mid-scroll loses their place — which is right for the list and wrong for
 * knowing whether anything happened. So this polls the head of the same feed
 * on its own key, renders nothing from it, and lets the reader decide when the
 * list moves.
 *
 * Comparison is on `createdAt`, not on ids: a post is visible at status
 * `signed` before it mints and the reaper cron recycles its tokenId, so ids
 * aren't stable enough to test identity across two fetches.
 *
 * Mirrors the web hook of the same name in dehubweb's use-unified-feed.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getUnifiedFeedSignal, type UnifiedFeedParams } from "../services/feed.unified.service";
import { engagementGeneration } from "../libs/engagementCache";
import { getNFT } from "../services/nft.service";
import { mergeLiveCounts, refreshEditedPosts, type RawFeedRow, type ReactionPoll } from "../libs/liveCounts";

/** Rows pulled per poll. Also the ceiling on the count the pill can show. */
const HEAD_SIZE = 20;

/**
 * How often the visible head is re-checked while the feed is on screen.
 * The response is also merged into every cached copy of each post, so views
 * and reactions move on screen without the reader pulling to refresh.
 */
export const LIVE_ENGAGEMENT_POLL_MS = 45_000;

interface UseNewPostsSignalOptions {
  /** Poll only while this tab is on screen. */
  enabled: boolean;
  /**
   * Whether position in this list means time. The pill is suppressed when it
   * does not — but the poll still runs, because refreshing the counts on the
   * cards already rendered is worth doing under every sort.
   */
  chronological?: boolean;
  /** The same params the list is using, so the head matches the list. */
  params?: Partial<UnifiedFeedParams>;
  /** `createdAt` of the newest post currently rendered. */
  newestCreatedAt?: string;
  /**
   * Ids the list already has. A timestamp alone cannot say "new": it says
   * "above the top row", and the two stop meaning the same thing the moment
   * the head and the list disagree about order, or the list's first page goes
   * stale while this poll keeps running. Either way a row already on screen
   * reads as new, tapping the pill fetches the same rows back, and the badge
   * never clears — which is exactly how the web hook's phantom badge behaved
   * before dehubweb#821. Something already here is not new, whatever its
   * timestamp says.
   */
  knownIds?: Pick<ReadonlySet<string>, "has">;
  /**
   * Whether the list would actually render this row. The list drops rows the
   * poll can still see — locally deleted posts, watched videos, live posts
   * with no stream behind them — and counting one of those promises a post
   * that a refresh can never surface. Web calls this count symmetry: any
   * filter the list applies has to be applied here too.
   */
  isRenderable?: (row: any) => boolean;
  /**
   * True while the list is being dragged or flung. A poll that lands mid-fling
   * rewrites cached pages and re-renders cards under the finger, which is a
   * visible hitch; the merge waits and the list calls `flushLiveCounts` once
   * the scroll settles.
   */
  scrolling?: RefObject<boolean>;
  /** Current native viewability set, read only when the scheduled poll fires. */
  visibleTokenIds?: RefObject<readonly number[]>;
}

export interface NewPostAuthor {
  address: string;
  name: string;
  /** Raw avatar path or URL; resolve with getAvatarUrl. */
  avatar?: string;
}

const NO_AUTHORS: NewPostAuthor[] = [];

/** The identity a feed row is known by, across both queries. */
export function feedRowId(row: any): string | undefined {
  const id = row?.tokenId ?? row?.id ?? row?.stream?.tokenId;
  return id == null ? undefined : String(id);
}

/**
 * React Native has no document visibility, and this app does not wire
 * react-query's focusManager to AppState — so without this the poll would keep
 * hitting the API from a backgrounded app.
 */
function useAppIsActive(): boolean {
  const [isActive, setIsActive] = useState(() => AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) =>
      setIsActive(next === "active"),
    );
    return () => sub.remove();
  }, []);

  return isActive;
}

export function useNewPostsSignal({
  enabled,
  chronological = true,
  params,
  newestCreatedAt,
  knownIds,
  isRenderable,
  scrolling,
  visibleTokenIds,
}: UseNewPostsSignalOptions) {
  const appIsActive = useAppIsActive();
  const queryClient = useQueryClient();
  // `newestCreatedAt` doubles as "the list has rendered something": every feed
  // row carries createdAt whatever the sort, so this also keeps the poll from
  // competing with the first page.
  const polling = enabled && appIsActive && !!newestCreatedAt;

  const { data, isFetchedAfterMount } = useQuery({
    queryKey: ["home-feed-head", params ?? {}],
    queryFn: async () => {
      const poll = { generation: engagementGeneration(), startedAt: Date.now() };
      const page = await getUnifiedFeedSignal({ ...(params || {}), limit: HEAD_SIZE }, visibleTokenIds?.current ?? []);
      return { ...page, poll };
    },
    enabled: polling,
    refetchInterval: polling ? LIVE_ENGAGEMENT_POLL_MS : false,
    staleTime: LIVE_ENGAGEMENT_POLL_MS / 2,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  // The rows this poll already paid for carry current counts for the head of
  // the feed — the cards the reader is most likely looking at. Folding them in
  // is what makes views and likes move without a pull-to-refresh; the pill
  // below is the same request's other job. See libs/liveCounts.
  const pendingRows = useRef<{ rows: RawFeedRow[]; poll: ReactionPoll } | null>(null);
  const flushLiveCounts = useCallback(() => {
    const pending = pendingRows.current;
    if (!pending) return;
    pendingRows.current = null;
    mergeLiveCounts(queryClient, pending.rows, pending.poll);
  }, [queryClient]);

  useEffect(() => {
    // A cached head on remount may predate a vote on this or another device.
    if (!isFetchedAfterMount || !data?.poll) return;
    const rows = [...data.result, ...(data.visibleResult ?? [])] as unknown as RawFeedRow[];
    pendingRows.current = { rows, poll: data.poll };
    if (!scrolling?.current) flushLiveCounts();
    void refreshEditedPosts(queryClient, rows, async (id) => (await getNFT(id, { allowAnonymous: true })).result as RawFeedRow);
  }, [data, isFetchedAfterMount, flushLiveCounts, scrolling, queryClient]);

  const signal = useMemo(() => {
    const newest = chronological && newestCreatedAt ? Date.parse(newestCreatedAt) : NaN;
    if (!data || Number.isNaN(newest)) return { newPostCount: 0, atCap: false, newPostAuthors: NO_AUTHORS, latestNewAt: 0 };

    let latestNewAt = 0;
    const newer = (data.result || []).filter((item: any) => {
      const raw = item?.createdAt || item?.created_at || item?.stream?.createdAt;
      const stamp = raw ? Date.parse(raw) : NaN;
      if (Number.isNaN(stamp) || stamp <= newest) return false;
      const id = feedRowId(item);
      if (id && knownIds?.has(id)) return false;
      if (isRenderable && !isRenderable(item)) return false;
      latestNewAt = Math.max(latestNewAt, stamp);
      return true;
    });

    // The faces on the pill: the newest few distinct authors, newest first.
    const newPostAuthors: NewPostAuthor[] = [];
    for (const item of newer as any[]) {
      const address = String(item?.minter || item?.minterUser?.address || "").toLowerCase();
      if (!address || newPostAuthors.some((a) => a.address === address)) continue;
      newPostAuthors.push({
        address,
        name: item?.minterUser?.displayName || item?.minterDisplayName || item?.minterUser?.username || item?.minterUsername || "",
        avatar: item?.minterUser?.avatarImageUrl || item?.avatarImageUrl || item?.minterAvatarUrl || undefined,
      });
      if (newPostAuthors.length === 3) break;
    }

    return {
      newPostCount: newer.length,
      // Every row came back newer, so there are likely more than were fetched.
      atCap: newer.length >= HEAD_SIZE,
      newPostAuthors,
      /** createdAt (ms) of the newest post counted; a tapped chip stays away
       *  until a post newer than this one turns up. */
      latestNewAt,
    };
  }, [data, newestCreatedAt, chronological, knownIds, isRenderable]);

  return useMemo(() => ({ ...signal, flushLiveCounts }), [signal, flushLiveCounts]);
}

export default useNewPostsSignal;
