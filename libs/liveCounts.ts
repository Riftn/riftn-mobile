/**
 * Live engagement counts
 * ======================
 * Folds fresh counts into feed pages the reader is already looking at, without
 * touching the list itself.
 *
 * The list query is never pulled out from under a reader mid-scroll — that is
 * why the feeds do not refetch on focus. But counts are the part of a card that
 * genuinely goes out of date while it is on screen, and leaving them frozen is
 * what makes a post read 0 likes here and 1 like on its author's profile.
 * Patching count fields alone keeps the numbers honest and the reader's place
 * intact.
 *
 * Only fresh polls with complete viewer state may replace a reaction,
 * and only if they began after the local vote settled. All cache patches
 * preserve updatedAt so they cannot postpone the next revalidation.
 *
 * Mirrors dehubweb's src/lib/live-counts.ts.
 */

import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { asReaction } from "./reactions";
import { acceptPolledReaction, markReactionSettled, engagementGeneration, engagementKeyOf, reconcileEngagement, type EngagementFields } from "./engagementCache";
import { afterListsQuiet } from "./scrollActivity";

/** A raw /api/feed row, as cached in a feed page's `result`. */
export type RawFeedRow = Record<string, any>;

/**
 * Query-key roots whose pages hold feed rows. Same list the persister trims
 * (config/queryClient.ts) — every infinite feed in the app.
 */
const FEED_ROOTS = ["home-feed", "home-images", "home-shorts", "infinite-feed"];

/**
 * Query-key roots that hold ONE post as `{ result: row }` (the getNFT shape):
 * the boosted posts at the top of Home and down it.
 */
export const SINGLE_POST_ROOTS = ["boosted-post"];

function hasViewerReaction(row: RawFeedRow): boolean {
  const reaction = asReaction(row.myReaction);
  return (row.myReaction === null || (reaction !== null && reaction === row.myReaction))
    && row.isLiked === (reaction !== null && reaction !== "dislike")
    && row.isDisliked === (reaction === "dislike");
}

const NON_VOTE_FIELDS = [
  "totalViews",
  "views",
  "commentCount",
  "totalTips",
  "totalReposts",
  "reposts",
  "quotes",
] as const;

const LIVE_COUNT_FIELDS = [...NON_VOTE_FIELDS, "totalVotes", "reactionCounts", "likes", "dislikes"] as const;
const LIVE_REACTION_FIELDS = [...LIVE_COUNT_FIELDS, "isLiked", "isDisliked", "myReaction"] as const;
type LiveFields = readonly (typeof LIVE_REACTION_FIELDS)[number][];

/** Counts are numbers or small flat objects (`totalVotes`, `reactionCounts`). */
function sameCount(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a && b && typeof a === "object" && typeof b === "object") {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/** Mirrors FeedCard's identity resolution, minus the stream fallback. */
function idOf(row: RawFeedRow | undefined): string {
  const raw = row?.tokenId ?? row?.id;
  return raw == null ? "" : String(raw);
}

export type ReactionPoll = { generation: number; startedAt: number };
type Refresh = { row: RawFeedRow; poll?: ReactionPoll };
const pending = new WeakMap<QueryClient, { generation: number; fresh: Map<string, Refresh> }>();

/**
 * Fold fresh engagement counts into every cached feed page. Rows the caches do
 * not hold are ignored, and an item whose numbers have not moved is handed back
 * by reference so the list's memoised rows do not re-render.
 */
export function mergeLiveCounts(
  queryClient: QueryClient,
  rows: readonly RawFeedRow[],
  poll?: ReactionPoll,
): void {
  if (!rows?.length) return;
  // Pagination still returns its page immediately. Only updating the copies
  // already on screen waits. Coalesce the head poll and page fetches so a
  // single stop doesn't walk and rewrite the same cache multiple times.
  const generation = engagementGeneration();
  if (poll && poll.generation !== generation) return;
  const current = pending.get(queryClient);
  const batch = current?.generation === generation ? current : { generation, fresh: new Map<string, Refresh>() };
  for (const row of rows) {
    const id = idOf(row);
    if (id) batch.fresh.set(id, { row, poll });
  }
  if (batch === current || !batch.fresh.size) return;
  pending.set(queryClient, batch);
  afterListsQuiet(() => {
    if (pending.get(queryClient) !== batch) return;
    pending.delete(queryClient);
    if (batch.generation !== engagementGeneration()) return;
    applyLiveCounts(queryClient, batch.fresh);
  });
}

function applyLiveCounts(queryClient: QueryClient, fresh: Map<string, Refresh>) {
  const fields = new Map<string, LiveFields>();
  const rows: RawFeedRow[] = [];
  for (const [id, { row, poll }] of fresh) {
    if (poll && hasViewerReaction(row)) {
      // A late response can still refresh views, but its totals predate our vote.
      const accepted = acceptPolledReaction(id, poll.startedAt);
      fields.set(id, accepted ? LIVE_REACTION_FIELDS : NON_VOTE_FIELDS);
      if (!accepted) continue;
    }
    rows.push(row);
  }
  reconcileEngagement(rows);
  patchCachedRows(queryClient, item => {
    const id = idOf(item);
    const update = fresh.get(id);
    return update ? patchCounts(item, update.row, fields.get(id) ?? LIVE_COUNT_FIELDS) : item;
  });
}

type ConfirmedReaction = Pick<EngagementFields,
  "isLiked" | "isDisliked" | "myReaction" | "likeCount" | "dislikeCount" | "reactionCounts"
>;

/** Persist local votes only once the write succeeds. */
export function cacheConfirmedReaction(
  queryClient: QueryClient,
  key: string,
  vote: ConfirmedReaction,
  generation: number,
): void {
  if (!key || generation !== engagementGeneration()) return;
  markReactionSettled(key);
  patchCachedRows(queryClient, item => {
    if (engagementKeyOf(item) !== key) return item;
    return {
      ...item,
      isLiked: vote.isLiked,
      isDisliked: vote.isDisliked,
      myReaction: vote.myReaction,
      reactionCounts: vote.reactionCounts,
      totalVotes: { ...item.totalVotes, for: vote.likeCount, against: vote.dislikeCount },
      ...("likes" in item ? { likes: vote.likeCount } : {}),
      ...("dislikes" in item ? { dislikes: vote.dislikeCount } : {}),
    };
  });
}

function patchCachedRows(queryClient: QueryClient, patch: (item: RawFeedRow) => RawFeedRow) {
  // One traversal covers every feed and boost, even on long-lived sessions
  // with thousands of unrelated cached queries.
  for (const query of queryClient.getQueryCache().getAll()) {
    const root = query.queryKey[0];
    if (typeof root !== "string") continue;
    if (FEED_ROOTS.includes(root)) {
      const data = query.state.data as
        | InfiniteData<{ result?: RawFeedRow[] }>
        | undefined;
      if (!data?.pages?.length) continue;

      // Most cached pages have no matching update. Copy only on the first
      // changed count, so a fling settling doesn't allocate a second feed.
      let pages: typeof data.pages | undefined;
      for (let i = 0; i < data.pages.length; i++) {
        const page = data.pages[i];
        if (!Array.isArray(page?.result)) continue;
        let result: RawFeedRow[] | undefined;
        for (let j = 0; j < page.result.length; j++) {
          const item = page.result[j];
          const next = patch(item);
          if (next === item) continue;
          result ??= page.result.slice();
          result[j] = next;
        }
        if (!result) continue;
        pages ??= data.pages.slice();
        pages[i] = { ...page, result };
      }
      if (!pages) continue;

      // Keep the entry's own freshness stamp. This is a count patch, not a
      // refetch: letting it look like one would push the next revalidation out
      // by another staleTime every time the poll landed.
      queryClient.setQueryData(query.queryKey, { ...data, pages }, {
        updatedAt: query.state.dataUpdatedAt,
      });
    } else if (SINGLE_POST_ROOTS.includes(root)) {
      // Boosts live in their own caches, outside the organic pages.
      const data = query.state.data as { result?: RawFeedRow } | undefined;
      const item = data?.result;
      if (!item || typeof item !== "object") continue;
      const next = patch(item);
      if (next === item) continue;
      queryClient.setQueryData(query.queryKey, { ...data, result: next }, {
        updatedAt: query.state.dataUpdatedAt,
      });
    }
  }
}

/** Older edits were already in the page when it was fetched or restored. */
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const EDITED_FIELDS = ["name", "description"] as const;
/** The edit each post was last brought up to, or is being. */
const seenEdits = new Map<string, string>();

/**
 * A post edited on the website kept its old words on the phone until the feed
 * was pulled down. The poll says which posts were edited; those few are read
 * again and only their words change, in place.
 */
export async function refreshEditedPosts(
  queryClient: QueryClient,
  rows: readonly RawFeedRow[],
  load: (id: string) => Promise<RawFeedRow | null | undefined>,
): Promise<void> {
  await Promise.all(rows.map(async (row) => {
    const id = idOf(row);
    const editedAt = row.editedAt;
    if (!id || typeof editedAt !== "string" || seenEdits.get(id) === editedAt) return;
    if (Date.now() - Date.parse(editedAt) > EDIT_WINDOW_MS) return;
    seenEdits.set(id, editedAt);
    let fresh: RawFeedRow | null | undefined;
    try {
      fresh = await load(id);
    } catch {
      fresh = null;
    }
    // Asked again at the next poll.
    if (!fresh) { seenEdits.delete(id); return; }
    const words = fresh;
    afterListsQuiet(() => patchCachedRows(queryClient, (item) => {
      if (idOf(item) !== id || EDITED_FIELDS.every((field) => !(field in words) || item[field] === words[field])) return item;
      const next = { ...item };
      for (const field of EDITED_FIELDS) if (field in words) next[field] = words[field];
      return next;
    }));
  }));
}

function patchCounts(item: RawFeedRow, row: RawFeedRow, fields: LiveFields): RawFeedRow {
  if (row === item) return item;
  let patch: RawFeedRow | undefined;
  for (const field of fields) {
    if (!(field in row)) continue;
    if (sameCount(item[field], row[field])) continue;
    patch ??= { ...item };
    patch[field] = row[field];
  }
  return patch ?? item;
}

export default mergeLiveCounts;
