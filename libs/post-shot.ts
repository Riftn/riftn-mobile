/**
 * "Screenshot post": a clean picture of a post or a comment. The site draws it
 * (riftn.com/post-shot) so it is the same picture on the web and in the app;
 * this holds the rules both the menus and the preview need.
 */
import { isGatedPost } from "./content-gate";

/** Bump with the page on riftn.com, so nobody draws with a stale copy. */
export const POST_SHOT_PAGE = "https://riftn.com/post-shot/?v=1";
/** How long the page has to come up, and then to draw one picture. */
export const POST_SHOT_READY_MS = 15_000;
export const POST_SHOT_DRAW_MS = 45_000;

export type PostShotFailure = "restricted" | "photo" | "long" | "unavailable";

export interface PostShotAsk {
  id: number;
  tokenId: string;
  commentId?: string;
  theme: "light" | "dark";
  showPost: boolean;
  labels: { quoteGone: string };
}

export type PostShotAnswer =
  | { type: "ready" }
  | { type: "done"; id: number; base64: string; width: number; height: number }
  | { type: "failed"; id: number; reason: PostShotFailure };

const numeric = (id: unknown): boolean => /^[1-9]\d*$/.test(String(id ?? ""));

/** A post anyone can open, signed out. Paid, subscriber, private and age-rated ones have no picture. */
export function canScreenshotPost(post: any): boolean {
  return !!post && numeric(post.tokenId ?? post.id)
    && !isGatedPost(post) && !post.isPPV && !post.isLocked
    && !post.plansDetails?.length
    && !post.isHidden && !post.isDeleted && !post.spoilerText
    && (!post.contentRating || post.contentRating === "safe");
}

// A comment knows its post's id and nothing else about it. The post's own card
// says here when that post is closed, so its comments drop the option too.
const closed = new Set<string>();
export function setPostShotClosed(tokenId: number | string, isClosed: boolean): void {
  if (isClosed) closed.add(String(tokenId));
  else closed.delete(String(tokenId));
}
export const canScreenshotComment = (tokenId: unknown, commentId: unknown): boolean =>
  numeric(tokenId) && numeric(commentId) && !closed.has(String(tokenId));

/** The script that asks the page for a picture. */
export const postShotScript = (ask: PostShotAsk): string =>
  `window.riftnShot && window.riftnShot(${JSON.stringify(ask).replace(/[\u2028\u2029]/g, "")}); true;`;

const REASONS: readonly string[] = ["restricted", "photo", "long", "unavailable"];

/** What the page said, or null for anything that is not a well-formed answer from it. */
export function readPostShotAnswer(data: string): PostShotAnswer | null {
  let message: any;
  try { message = JSON.parse(data); } catch { return null; }
  if (message?.source !== "post-shot") return null;
  if (message.type === "ready") return { type: "ready" };
  if (message.type === "failed") {
    return { type: "failed", id: Number(message.id), reason: REASONS.includes(message.reason) ? message.reason : "unavailable" };
  }
  const base64 = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(message.png ?? ""))?.[1];
  if (message.type !== "done" || !base64 || !(message.width > 0) || !(message.height > 0)) return null;
  return { type: "done", id: Number(message.id), base64, width: message.width, height: message.height };
}
