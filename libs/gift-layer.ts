/**
 * Rules for the layer that draws tip gifts in the app (GiftShowOverlay), kept
 * apart from it so they can be checked without a web view.
 */
export type GiftJob = { key: string; name?: string; at: number };

/** A gift that has waited longer than this for the layer is not played: its tip card left long ago. */
export const GIFT_FRESH_MS = 12_000;
/** The page reports back well inside this on any connection a live plays on. */
export const GIFT_LAYER_READY_MS = 10_000;
/** The waits before each new try at bringing the layer up. After the last, the next gift tries again. */
export const GIFT_LAYER_RETRY_MS: readonly number[] = [1200, 4000];

/** The waiting gifts still worth playing at `now`, oldest first. */
export function freshGiftJobs(jobs: GiftJob[], now: number): GiftJob[] {
  return jobs.filter((job) => now - job.at <= GIFT_FRESH_MS);
}
