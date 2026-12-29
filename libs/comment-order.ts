import type { Comment } from "../services/nft.service";
import { authorThreadFirst, isAuthorThreadRoot } from "./author-thread";

export type CommentSort = "recent" | "oldest" | "liked";
export const COMMENT_SORTS: CommentSort[] = ["recent", "oldest", "liked"];

/** `query` in what the comment says or in its writer's name. */
export function commentMatches(c: Comment, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return [c.content, c.user?.username, c.user?.displayName].some((v) => typeof v === "string" && v.toLowerCase().includes(q));
}

/**
 * Reorders whole threads (a root and every reply under it) and, with a query,
 * keeps only the threads where some row matches. The post author's straight
 * comments always lead, oldest first, like an X thread. Recent is the order the
 * server sent — tagged people's replies, pins, anchors, tips and creator
 * answers already on top — so it is left alone; Oldest and Liked re-sort the
 * rest under the tagged and pinned roots,
 * which holds the top whichever way the reader sorts, as on web.
 */
export function orderThreads<T extends Comment & { depth: number }>(rows: T[], sort: CommentSort, query: string, author?: string): T[] {
  const q = query.trim().toLowerCase();
  const hasAuthorThread = rows.some((c) => c.depth === 0 && isAuthorThreadRoot(c, author));
  if (sort === "recent" && !q && !hasAuthorThread) return rows;
  const threads: T[][] = [];
  rows.forEach((c) => {
    if (c.depth === 0 || !threads.length) threads.push([c]);
    else threads[threads.length - 1].push(c);
  });
  const kept = q ? threads.filter((t) => t.some((c) => commentMatches(c, q))) : threads;
  if (sort !== "recent") {
    const time = (c: T) => new Date(c.createdAt).getTime() || 0;
    kept.sort((a, b) => {
      // What the people the post tags wrote leads whichever way the reader
      // sorts, as the server orders Recent and as on web.
      const tagged = Number(!!b[0].taggedReplied) - Number(!!a[0].taggedReplied);
      if (tagged) return tagged;
      const pinned = Number(!!b[0].isPinned) - Number(!!a[0].isPinned);
      if (pinned) return pinned;
      return sort === "liked" ? (b[0].likeCount ?? 0) - (a[0].likeCount ?? 0) : time(a[0]) - time(b[0]);
    });
  }
  // The author's own thread leads whichever way the reader sorts, oldest first.
  const byRoot = new Map(kept.map((t) => [t[0], t]));
  return authorThreadFirst(kept.map((t) => t[0]), author).flatMap((root) => byRoot.get(root) ?? []);
}
