/**
 * Several photos in one reply
 * ===========================
 * A Requests comment row holds one attachment, so when someone sends several
 * photos the first rides on their comment and each extra one is saved as a
 * bare photo reply right after it. Shown as saved, that reads as a stack of
 * empty rows, each with its own avatar, name and buttons.
 *
 * This folds those follow-up photos back onto the comment they came with, so
 * the thread shows one comment with one photo grid. Same rule as web
 * (src/lib/comment-photo-groups.ts); it only reads what was saved, so threads
 * sent before it existed fold too.
 */
import type { Comment } from "../services/nft.service";

/** Follow-up photos land within seconds of each other; this leaves room for a slow upload. */
export const PHOTO_FOLLOW_UP_MS = 3 * 60 * 1000;

export interface PhotoThread {
  comment: Comment;
  replies: Comment[];
}

const isBarePhoto = (comment: Comment) => !!comment.imageUrl && !comment.content?.trim();
const timeOf = (comment: Comment) => new Date(comment.createdAt).getTime();
const who = (comment: Comment) => (comment.address || comment.user?.address || "").toLowerCase();

export interface FoldedPhotoThreads<T extends PhotoThread> {
  threads: T[];
  /** Comment id to the photo replies folded into it, in the order sent. */
  photos: Map<number, Comment[]>;
}

export function foldPhotoFollowUps<T extends PhotoThread>(threads: T[]): FoldedPhotoThreads<T> {
  const photos = new Map<number, Comment[]>();
  const out = threads.map((thread) => {
    const ordered = [...thread.replies].sort((a, b) => timeOf(a) - timeOf(b));
    const absorbed = new Set<number>();
    let head: Comment | null = thread.comment.imageUrl ? thread.comment : null;
    let lastAt = head ? timeOf(head) : 0;
    for (const reply of ordered) {
      const at = timeOf(reply);
      if (head && isBarePhoto(reply) && who(reply) && who(reply) === who(head) && at >= lastAt && at - lastAt <= PHOTO_FOLLOW_UP_MS) {
        const list = photos.get(head.id);
        if (list) list.push(reply); else photos.set(head.id, [reply]);
        absorbed.add(reply.id);
        lastAt = at;
        continue;
      }
      head = reply.imageUrl ? reply : null;
      lastAt = head ? at : 0;
    }
    if (!absorbed.size) return thread;
    return { ...thread, replies: thread.replies.filter((reply) => !absorbed.has(reply.id)) };
  });
  return { threads: out, photos };
}

/** The comment with its folded photos as one grid list, or itself when it has none. */
export function withPhotoGrid(comment: Comment, extras: Comment[] | undefined): Comment {
  if (!extras?.length || !comment.imageUrl) return comment;
  return { ...comment, photoUrls: [comment.imageUrl, ...extras.map((extra) => extra.imageUrl as string)] };
}
