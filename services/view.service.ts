import { apiClient } from "../libs";
import {
  isReplayWrap,
  VIDEO_MIN_WATCH_MS,
} from "../libs/view-replay";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { recordAnonViews } from "./anonView.service";


// Post view: counts the moment half of it is on screen. No dwell time — the
// same rule as web (view-tracker.ts): every impression is a view.
const POST_VISIBILITY_PERCENT = 0.5; // 50% of post must be visible

// Batch settings
const BATCH_MAX_SIZE = 50; // Max tokens per batch request
const BATCH_FLUSH_INTERVAL_MS = 5000; // Flush batch every 5 seconds
const BATCH_FLUSH_ON_COUNT = 20; // Flush when batch reaches this size

// One counted view per viewer per post per 30 minutes — the API's cooldown.
// After that, seeing the post again is another view, the way X counts
// impressions.
const VIEW_COOLDOWN_PREFIX = "dhb_view_cooldowns";
const VIEW_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes

// Active account for scoped cooldown storage
let activeViewAccount: string | null = null;

/** Set the active account for view cooldown scoping. Call on login/switch. */
export function setViewAccount(address: string | null): void {
  const prev = activeViewAccount;
  activeViewAccount = address ? address.toLowerCase() : null;
  // Reset in-memory state when account changes
  if (prev !== activeViewAccount) {
    viewCooldowns = {};
    cooldownsLoaded = false;
    recordedViews.clear();
  }
}

function viewCooldownKey(): string {
  return activeViewAccount
    ? `${VIEW_COOLDOWN_PREFIX}:${activeViewAccount}`
    : VIEW_COOLDOWN_PREFIX;
}

// In-memory guard to avoid duplicate submissions per session
const recordedViews = new Set<string>();

// Views being sent right now. Progress ticks arrive every half second, so on a
// slow or failing connection each tick used to send the same view again until
// the first answer came back.
const viewsInFlight = new Set<string>();

// Pending batch of token IDs to submit, split by which backend they belong to.
// A signed-in viewer's views go to the Riftn API, a signed-out viewer's to the
// anon-views edge function, and auth state can change between a view being
// queued and the batch flushing — so the destination is decided at queue time,
// not at flush time.
let pendingBatchTokenIds: Set<string> = new Set();
let pendingAnonBatchTokenIds: Set<string> = new Set();
let batchFlushTimer: ReturnType<typeof setTimeout> | null = null;

function totalPendingViews(): number {
  return pendingBatchTokenIds.size + pendingAnonBatchTokenIds.size;
}

// View cooldown cache (loaded from AsyncStorage)
let viewCooldowns: Record<string, number> = {};
let cooldownsLoaded = false;

export type TokenId = number | string;

export interface RecordViewOptions {
  tokenId: TokenId;
  positionMs: number; // current playback position in ms
  durationMs?: number | null; // total duration in ms (if known)
  account?: string | null; // wallet/account if available
  isSignedIn?: boolean; // explicit signed-in state (preferred)
}

export interface PostViewTrackingState {
  tokenId: TokenId;
  visibleStartTime: number | null; // timestamp when post became 50%+ visible
  hasRecordedView: boolean;
}

export interface BatchViewResponse {
  success: boolean;
  processed: number;
  newUniqueViews: number;
  rateLimited: number;
}

async function loadCooldowns(): Promise<void> {
  if (cooldownsLoaded) return;
  try {
    const stored = await AsyncStorage.getItem(viewCooldownKey());
    if (stored) {
      viewCooldowns = JSON.parse(stored);
      // Prune expired entries
      const now = Date.now();
      const pruned: Record<string, number> = {};
      for (const [key, expiry] of Object.entries(viewCooldowns)) {
        if (expiry > now) pruned[key] = expiry;
      }
      viewCooldowns = pruned;
    }
  } catch (e) {
    console.warn("[ViewService] Failed to load cooldowns", e);
    viewCooldowns = {};
  }
  cooldownsLoaded = true;
}

async function saveCooldowns(): Promise<void> {
  try {
    await AsyncStorage.setItem(viewCooldownKey(), JSON.stringify(viewCooldowns));
  } catch (e) {
    console.warn("[ViewService] Failed to save cooldowns", e);
  }
}

// One write per flush, not one per token. A 20-token batch used to serialise
// the whole cooldown map twenty times in a row on the JS thread, every five
// seconds of scrolling.
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSaveCooldowns(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void saveCooldowns();
  }, 250);
}

function setCooldown(tokenId: TokenId): void {
  const key = keyFor(tokenId);
  viewCooldowns[key] = Date.now() + VIEW_COOLDOWN_MS;
  scheduleSaveCooldowns();
}

/**
 * Compute the minimum watch time threshold for counting a video view.
 * Matches web (view-tracker.ts): any playback counts.
 */
export function computeVideoViewThresholdMs(_durationMs?: number | null): number {
  // Any playback is a view: no watch-time or percentage threshold.
  return 0;
}

/** Determines if the user is authenticated enough to record a view. */
function hasAuth(opts: RecordViewOptions): boolean {
  if (typeof opts.isSignedIn === "boolean") return opts.isSignedIn;
  return !!opts.account; // fallback: consider presence of account as signed-in
}

/** Normalize tokenId to a stable string key. */
function keyFor(tokenId: TokenId): string {
  return String(tokenId);
}

/**
 * Record a video view via GET /record-view/{tokenId} when eligibility is met.
 * - Once per WATCH, not once per post: the in-memory guard closes the current
 *   watch so a progress tick storm submits once, and `resetRecordedView`
 *   re-arms it for a replay or a reopen. The feed cooldown deliberately does
 *   NOT apply here. The API's 30-minute per-viewer-per-post cooldown is the
 *   backstop.
 * - Threshold: 10% of duration OR 3 seconds, whichever is first.
 * - Signed-out viewers count too: their views go to the `anon-views` edge
 *   function, since the Riftn API rejects unauthenticated view calls.
 *
 * Returns true if a view was submitted this call, false otherwise.
 */
export async function recordViewIfEligible(opts: RecordViewOptions): Promise<boolean> {
  const { tokenId, positionMs, durationMs } = opts;

  const id = keyFor(tokenId);
  if (recordedViews.has(id) || viewsInFlight.has(id)) return false;

  const threshold = computeVideoViewThresholdMs(durationMs ?? undefined);
  // Allow a tiny epsilon to account for timing jitter
  const epsilon = 200;
  if (positionMs + epsilon < threshold) return false;

  const signedIn = hasAuth(opts);

  viewsInFlight.add(id);
  try {
    if (signedIn) {
      await apiClient.get(`/record-view/${encodeURIComponent(id)}`, { isAuthRequired: true });
    } else {
      const result = await recordAnonViews([id]);
      if (!result?.success) return false;
    }
    // No setCooldown: that store is the FEED's impression dedup, and a video
    // that counts every watch must not write itself into it.
    recordedViews.add(id);
    return true;
  } catch (e) {
    console.error("[ViewService] recordView error", e);
    return false;
  } finally {
    viewsInFlight.delete(id);
  }
}

/**
 * Re-arm one post so the next watch counts again.
 *
 * The guard above exists to stop a progress tick storm submitting the same
 * watch twenty times, not to cap a video at one view per person. Clearing it
 * between watches is what makes a replay a second view.
 */
export function resetRecordedView(tokenId: TokenId): void {
  recordedViews.delete(keyFor(tokenId));
}

/**
 * Helper that returns a lightweight recorder to call from onProgress.
 * Usage:
 *   const rec = createViewRecorder({ tokenId, isSignedIn, account });
 *   onProgress={(pos, dur) => rec.onProgress(pos, dur)}
 */
export function createViewRecorder(base: Pick<RecordViewOptions, "tokenId" | "isSignedIn" | "account">) {
  let done = false;
  let lastPositionMs = 0;
  let lastCountedAt = 0;

  /** Re-arm after a replay. Keeps the clock, which is what paces the next one. */
  const rearmForReplay = () => {
    done = false;
    resetRecordedView(base.tokenId);
  };

  const reset = () => {
    done = false;
    lastPositionMs = 0;
    lastCountedAt = 0;
    resetRecordedView(base.tokenId);
  };

  return {
    async onProgress(positionMs: number, durationMs?: number | null) {
      // Playback has jumped back to the top after a real watch — a replay.
      // Feed players are `loop = true`, so without this a looping video counts
      // once and never again however long it runs.
      //
      // Two things separate a replay from a scrub back to the start, which
      // produces the identical jump to zero:
      //
      //   where it jumped FROM — a loop or a deliberate restart wraps from the
      //     end. Dragging the scrubber left goes to zero from wherever the
      //     viewer happened to be, so requiring the previous tick to be near
      //     the end rejects it. With no duration to compare against there is
      //     nothing to test, so the interval below carries it alone.
      //   how long ago the last one counted — a six-second clip left looping in
      //     the feed wraps ten times a minute, and every wrap was a view. The
      //     floor matches the API's own 30s per-viewer-per-post limit, so this
      //     stops sending what the server would refuse anyway.
      //
      // The judgement itself is isReplayWrap, above and tested.
      if (
        done &&
        isReplayWrap({
          positionMs,
          lastPositionMs,
          durationMs,
          msSinceLastView: Date.now() - lastCountedAt,
        })
      ) {
        rearmForReplay();
      }
      lastPositionMs = positionMs;

      if (done) return false;
      const recorded = await recordViewIfEligible({ ...base, positionMs, durationMs });
      if (recorded) {
        done = true;
        lastCountedAt = Date.now();
      }
      return recorded;
    },
    hasRecorded() { return done; },
    /** Re-arm for the next watch. Call on unmount, or when the source changes. */
    reset,
  };
}

/**
 * Queue a post view for batch submission.
 * Called the moment a post is 50%+ visible.
 * Signed-out viewers are queued too, and go to the anonymous view backend.
 */
export async function queuePostView(tokenId: TokenId, isSignedIn: boolean): Promise<void> {
  await loadCooldowns();

  const id = keyFor(tokenId);

  // Skip only if already queued.
  if (pendingBatchTokenIds.has(id) || pendingAnonBatchTokenIds.has(id)) return;
  // No cooldown: every impression is a view.

  // Add to the pending batch for whichever backend this viewer belongs to
  if (isSignedIn) {
    pendingBatchTokenIds.add(id);
  } else {
    pendingAnonBatchTokenIds.add(id);
  }

  // Schedule flush if not already scheduled
  if (!batchFlushTimer) {
    batchFlushTimer = setTimeout(() => flushBatchViews(), BATCH_FLUSH_INTERVAL_MS);
  }

  // Flush immediately if batch is large enough
  if (totalPendingViews() >= BATCH_FLUSH_ON_COUNT) {
    flushBatchViews();
  }
}

/**
 * Flush pending batch views to the server.
 * Called automatically on timer or when batch reaches threshold.
 */
export async function flushBatchViews(): Promise<BatchViewResponse | null> {
  // Clear the timer
  if (batchFlushTimer) {
    clearTimeout(batchFlushTimer);
    batchFlushTimer = null;
  }
  
  // Get and clear pending batches
  const tokenIds = Array.from(pendingBatchTokenIds);
  const anonTokenIds = Array.from(pendingAnonBatchTokenIds);
  pendingBatchTokenIds.clear();
  pendingAnonBatchTokenIds.clear();

  if (tokenIds.length === 0 && anonTokenIds.length === 0) return null;

  const chunk_ = (ids: string[]): string[][] => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += BATCH_MAX_SIZE) {
      out.push(ids.slice(i, i + BATCH_MAX_SIZE));
    }
    return out;
  };

  let totalProcessed = 0;
  let totalNewViews = 0;
  let totalRateLimited = 0;

  // Signed-out views → anon-views edge function
  for (const chunk of chunk_(anonTokenIds)) {
    const result = await recordAnonViews(chunk);
    if (result?.success) {
      totalProcessed += result.submitted || 0;
      totalNewViews += result.recorded || 0;
      totalRateLimited += (result.submitted || 0) - (result.recorded || 0);
      chunk.forEach(id => setCooldown(id));
    }
  }

  // Signed-in views → Riftn API
  for (const chunk of chunk_(tokenIds)) {
    try {
      const response = await apiClient.post<BatchViewResponse>(
        "/view/batch",
        { tokenIds: chunk.map(id => parseInt(id, 10) || id) },
        { isAuthRequired: true }
      );
      
      if (response) {
        totalProcessed += response.processed || 0;
        totalNewViews += response.newUniqueViews || 0;
        totalRateLimited += response.rateLimited || 0;
        
        // Set cooldowns for successfully processed views
        chunk.forEach(id => setCooldown(id));
      }
    } catch (e) {
      console.error("[ViewService] Batch view error", e);
      // Re-add failed tokens back to pending (except those that might be rate limited)
      // Don't re-add to avoid infinite retry loops - they'll be tried on next scroll
    }
  }
  
  return {
    success: true,
    processed: totalProcessed,
    newUniqueViews: totalNewViews,
    rateLimited: totalRateLimited,
  };
}

/**
 * Force flush batch views (e.g., when app goes to background or unmounts).
 */
export function forceFlushBatchViews(): void {
  if (totalPendingViews() > 0) {
    flushBatchViews().catch(console.error);
  }
}

/**
 * Creates a visibility tracker for a single post/feed item.
 * Call `onVisibilityChange` when the item's visibility changes.
 * The tracker queues a view the moment the post is 50%+ visible, and again
 * each time it leaves the screen and comes back.
 */
export function createPostViewTracker(tokenId: TokenId, isSignedIn: boolean) {
  let hasRecorded = false;

  return {
    /**
     * Call this when visibility changes.
     * @param visiblePercent - Fraction of the item visible (0-1)
     */
    onVisibilityChange(visiblePercent: number): void {
      const isVisible = visiblePercent >= POST_VISIBILITY_PERCENT;

      // Scrolled away: re-arm, so coming back to it is another impression.
      if (!isVisible) {
        hasRecorded = false;
        return;
      }
      if (hasRecorded) return;

      hasRecorded = true;
      void queuePostView(tokenId, isSignedIn);
    },

    /** Check if view has been recorded */
    hasRecorded(): boolean {
      return hasRecorded;
    },

    /** Nothing is pending any more; kept so unmount callers stay unchanged. */
    cleanup(): void {},
  };
}

