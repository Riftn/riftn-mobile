import { useCallback, useSyncExternalStore } from "react";
import {
  resolveMyReaction,
  resolveReactionCounts,
  resolveLikeCount,
  resolveDislikeCount,
  type PostReaction,
  type ReactionCounts,
} from "./reactions";

/**
 * Cross-component overlay for optimistic engagement (like / dislike / save /
 * repost).
 *
 * THE BUG THIS FIXES
 * FeedCard keeps engagement in local useState seeded from `item.*`, and nothing
 * ever syncs it back. So a like was lost whenever the row was recycled out of
 * the window or the user navigated away and back, and HomeScreen mounts six
 * feed lists over the same posts, so liking in "All" left "Video" showing the
 * old count.
 *
 * Pending votes stay in memory so a failed request cannot reach the saved
 * feed. Once the server accepts a vote, cacheConfirmedReaction updates just
 * the reaction fields on cached posts, preserving their freshness timestamps.
 * Sign-out and profile changes clear both the overlay and the query cache.
 *
 * PATCHES ARE FIELD-SCOPED
 * Only the fields a handler actually touched are stored. Liking from a surface
 * that never loaded repost data therefore cannot clobber repost counts
 * elsewhere — the untouched fields keep coming from the item.
 */

export interface EngagementFields {
  isLiked: boolean;
  isDisliked: boolean;
  isSaved: boolean;
  isReposted: boolean;
  likeCount: number;
  dislikeCount: number;
  /** reposts + quotes, matching how FeedCard displays it. */
  repostCount: number;
  /**
   * Which of the ten reactions the viewer holds, or null for none.
   * `isLiked`/`isDisliked` remain its POLARITY, so a post the viewer loved
   * still reads as liked to anything that only knows about likes.
   */
  myReaction: PostReaction | null;
  /** Per-reaction totals — the most-used one leads on the card. */
  reactionCounts: ReactionCounts;
}

export type EngagementPatch = Partial<EngagementFields>;

interface Entry {
  patch: Readonly<EngagementPatch>;
  timestamp: number;
  reactionSettledAt?: number;
}

/**
 * Must outlast the query staleTime (5 min, config/queryClient.ts) so the
 * overlay is still in force if a refetch has not happened yet. It is
 * deliberately finite: expiry is what eventually lets corrected server values
 * win back if a write silently failed.
 */
export const ENGAGEMENT_TTL_MS = 15 * 60_000;
const MAX_ENTRIES = 500;

const store = new Map<string, Entry>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/**
 * Mirrors FeedCard's own identity resolution (`item.tokenId ?? item.id ??
 * stream?.tokenId`). String-coerced because UnifiedFeedItem.tokenId is
 * `number | string` while GetNFTsResult.tokenId is string-only.
 */
export function engagementKeyOf(item: any): string {
  const raw = item?.tokenId ?? item?.id ?? item?.stream?.tokenId;
  return raw == null ? "" : String(raw);
}

/**
 * Pure Map lookup — no Date.now() here. This is a useSyncExternalStore
 * getSnapshot, so it must return a referentially stable value; the TTL is
 * applied when the entry is read instead.
 */
function getEntry(key: string): Entry | undefined {
  return store.get(key);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function prune() {
  const now = Date.now();
  for (const [k, e] of store) {
    if (now - e.timestamp > ENGAGEMENT_TTL_MS) store.delete(k);
  }
  // Hard cap. Map iterates in insertion order and setEngagement re-inserts on
  // write, so the oldest-touched keys go first.
  if (store.size > MAX_ENTRIES) {
    const excess = store.size - MAX_ENTRIES;
    let i = 0;
    for (const k of store.keys()) {
      if (i++ >= excess) break;
      store.delete(k);
    }
  }
}

/** Merge a field-scoped patch for `key` and notify every mounted consumer. */
export function applyEngagement(key: string, patch: EngagementPatch): void {
  if (!key) return;
  const existing = store.get(key);
  const merged = { ...(existing?.patch ?? {}), ...patch };
  // Delete before set so insertion order tracks recency for the cap above.
  store.delete(key);
  store.set(key, {
    patch: Object.freeze(merged),
    timestamp: Date.now(),
    reactionSettledAt: patch.myReaction === undefined ? existing?.reactionSettledAt : undefined,
  });
  prune();
  emit();
}

/**
 * Roll back only the fields a failed request owned, leaving any other field
 * (possibly set by a different, successful action) untouched.
 */
export function revertEngagement(key: string, patch: EngagementPatch): void {
  applyEngagement(key, patch);
  if (patch.myReaction !== undefined) markReactionSettled(key);
}

export function markReactionSettled(key: string): void {
  const entry = store.get(key);
  if (entry) entry.reactionSettledAt = Date.now();
}

/** Drop only the completed vote. Saves and reposts have independent lifetimes. */
export function acceptPolledReaction(key: string, startedAt: number): boolean {
  const entry = store.get(key);
  if (!entry || entry.patch.myReaction === undefined || Date.now() - entry.timestamp > ENGAGEMENT_TTL_MS) return true;
  if (entry.reactionSettledAt === undefined || entry.reactionSettledAt >= startedAt) return false;
  const patch = { ...entry.patch };
  for (const field of ["isLiked", "isDisliked", "myReaction", "likeCount", "dislikeCount", "reactionCounts"] as const) {
    delete patch[field];
  }
  if (Object.keys(patch).length) store.set(key, { ...entry, patch: Object.freeze(patch) });
  else store.delete(key);
  emit();
  return true;
}

let generation = 0;
/** Invalidates any queued count refresh from a previous wallet. */
export const engagementGeneration = () => generation;

/** Call on sign-out / wallet change so one account's state cannot leak into another's. */
export function clearAllEngagement(): void {
  generation++;
  store.clear();
  emit();
}

/** Carry confirmed totals to copies whose viewer flags have not refetched yet. */
export function reconcileEngagement(rows: readonly any[]): void {
  let changed = false;
  for (const row of rows) {
    const key = engagementKeyOf(row);
    const entry = store.get(key);
    if (!entry || !itemHasViewerFields(row)) continue;
    const resolved = resolve(row, entry);
    const patch = { ...entry.patch };
    for (const field of Object.keys(patch) as (keyof EngagementFields)[]) {
      Object.assign(patch, { [field]: resolved[field] });
    }
    if (JSON.stringify(patch) === JSON.stringify(entry.patch)) continue;
    store.set(key, { ...entry, patch: Object.freeze(patch) });
    changed = true;
  }
  if (changed) emit();
}

function fromItem(item: any): EngagementFields {
  return {
    isLiked: !!item?.isLiked,
    isDisliked: !!item?.isDisliked,
    isSaved: !!item?.isSaved,
    isReposted: !!item?.isReposted,
    likeCount: resolveLikeCount(item),
    dislikeCount: resolveDislikeCount(item),
    repostCount: (item?.reposts || 0) + (item?.quotes || 0),
    myReaction: resolveMyReaction(item),
    reactionCounts: resolveReactionCounts(item),
  };
}

/**
 * Viewer-scoped fields the API includes only when it recognises the caller.
 * api.dehub.io answers an EXPIRED token with 200-and-none-of-these rather than
 * a 401, so their joint absence means "anonymous response", not "the viewer
 * has no engagement".
 */
const VIEWER_FIELDS = ["isLiked", "isDisliked", "isSaved", "isReposted", "myReaction", "isUnlocked", "isOwner"] as const;

export function itemHasViewerFields(item: any): boolean {
  return !!item && VIEWER_FIELDS.some((f) => item[f] !== undefined);
}

function resolve(item: any, entry: Entry | undefined): EngagementFields {
  const base = fromItem(item);
  if (!entry) return base;
  if (Date.now() - entry.timestamp > ENGAGEMENT_TTL_MS) return base;

  const p = entry.patch;

  // An anonymous response (expired token → 200 with every viewer field
  // stripped) expresses no opinion about this viewer; judging the overlay
  // against it would retire held reactions to neutral. Keep the patch until a
  // response that actually carries viewer fields agrees.
  if (!itemHasViewerFields(item)) return { ...base, ...p };
  // Retire the overlay once the server agrees on every flag we hold. Without
  // this the overlay would keep winning for the full TTL even after a
  // pull-to-refresh delivered authoritative counts, so a refreshed post would
  // visibly stop tracking other users' votes.
  //
  // myReaction has to be part of this check, not just the polarity flags:
  // swapping like → love leaves isLiked true on BOTH sides, so without it the
  // overlay would read as "confirmed" the instant it was written and the card
  // would snap straight back to 👍.
  const voteConfirmed =
    (p.isLiked === undefined || p.isLiked === base.isLiked) &&
    (p.isDisliked === undefined || p.isDisliked === base.isDisliked) &&
    (p.myReaction === undefined || p.myReaction === base.myReaction);
  const resolved = { ...base, ...p };
  // A pending save/repost must not freeze unrelated reaction totals.
  if (voteConfirmed) {
    resolved.isLiked = base.isLiked;
    resolved.isDisliked = base.isDisliked;
    resolved.myReaction = base.myReaction;
    resolved.likeCount = base.likeCount;
    resolved.dislikeCount = base.dislikeCount;
    resolved.reactionCounts = base.reactionCounts;
  }
  if (p.isSaved === undefined || p.isSaved === base.isSaved) resolved.isSaved = base.isSaved;
  if (p.isReposted === undefined || p.isReposted === base.isReposted) {
    resolved.isReposted = base.isReposted;
    resolved.repostCount = base.repostCount;
  }
  return resolved;
}

/**
 * Read the effective engagement for `item`, re-rendering whenever another
 * component writes to the same post. This is what keeps the six mounted home
 * feed lists in agreement without a refetch.
 */
export function useEngagement(item: any): EngagementFields {
  const key = engagementKeyOf(item);
  const getSnapshot = useCallback(() => getEntry(key), [key]);
  const entry = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return resolve(item, entry);
}

/** Non-reactive read, for seeding useState initializers on mount. */
export function peekEngagement(item: any): EngagementFields {
  return resolve(item, getEntry(engagementKeyOf(item)));
}

/**
 * True when a resolved API response actually represents a failure.
 * libs/api.client.ts only throws on `!response.ok`; a 200 carrying
 * `{ error: "..." }` resolves normally (see services/nft.service.ts:225, whose
 * return type is `Promise<{ error?: string } | undefined>`). Relying on
 * `.catch()` alone would let a soft failure be recorded as success.
 */
export function isFailedResponse(res: any): boolean {
  return !!res?.error;
}
