/**
 * Rewinding a live.
 *
 * The live server keeps the last few minutes of a broadcast, so after a slow
 * connection makes the picture jump the viewer can go back to where they were
 * and then return to live. Same rules as the phone app.
 */

/** Further back than this counts as behind, and "Go to live" is offered. */
const BEHIND_LIVE_SEC = 3;
/** Stay this far inside the oldest moment the server still keeps. */
const OLDEST_MARGIN_SEC = 4;

/**
 * Seconds behind live. A live always plays a few seconds late, so the smallest
 * distance seen so far is what counts as live.
 */
export function behindLive(offset: number | null | undefined, usual: number | null): number {
  if (offset == null || !Number.isFinite(offset)) return 0;
  return Math.max(0, offset - Math.min(usual ?? offset, offset));
}

export const isBehindLive = (behind: number) => behind > BEHIND_LIVE_SEC;

/**
 * How far one press moves: never past the oldest moment kept, never past live.
 * `position` is the playhead inside the part of the broadcast still kept.
 */
export function liveStep(delta: number, position: number, behind: number): number {
  if (delta > 0) return Math.min(delta, behind);
  return -Math.min(-delta, Math.max(0, position - OLDEST_MARGIN_SEC));
}
