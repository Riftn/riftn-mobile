/**
 * How long a post's text may be. Everyone gets 1,000 characters; Giant
 * Tortoise (100K) and every badge above it get 2,000. The API is the
 * authority (`textCharsPerPost` on the post-quota status) and enforces it on
 * publish and edit; anything lower or missing means 1,000.
 *
 * Article summaries stay at 500 whatever the tier. Kept in step with web's
 * `lib/post-text-limit.ts`.
 */
import type { PostQuotaStatus } from "../services/post-quota.service";

export const BASE_POST_TEXT_CHARS = 1000;

export function postTextLimit(quota: Pick<PostQuotaStatus, "textCharsPerPost"> | null | undefined): number {
  const n = quota?.textCharsPerPost;
  return typeof n === "number" && n >= BASE_POST_TEXT_CHARS ? n : BASE_POST_TEXT_CHARS;
}

/** 3000 → "3,000", without leaning on Intl. */
export function formatCharCount(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
