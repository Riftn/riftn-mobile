/**
 * The comment order the reader last picked (Recent, Oldest or Liked), kept per
 * device so the next post opens in the same order (Requests ff357def). Mirrors
 * web's src/lib/comment-sort-pref, same key. MMKV so the first render already
 * has it.
 */
import { storage } from './storage';
import { mirrorDurable, restoreDurable } from './durable-setting';
import type { CommentSort } from '../components/Comments/CommentTabRow';

const KEY = 'riftn.commentSort.v1';

export function readCommentSort(): CommentSort {
  try {
    const value = storage.getString(KEY);
    return value === 'oldest' || value === 'liked' ? value : 'recent';
  } catch {
    return 'recent';
  }
}

export function saveCommentSort(value: CommentSort): void {
  try {
    storage.set(KEY, value);
  } catch {
    // Storage unavailable: the pick still applies to this post.
  }
  mirrorDurable(KEY, value);
}

// A choice MMKV lost comes back from its copy on launch (see durable-setting).
export const commentSortRestored = restoreDurable(KEY, 'string', () => {});
