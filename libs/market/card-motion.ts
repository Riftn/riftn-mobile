/**
 * What a minted post's card may play: a short clip of a video post, or a GIF.
 * Paid, held, followers-only, hidden and mature posts stay a still picture.
 */
export type CardMotion = { kind: 'video' | 'gif'; url: string };

interface MotionPost {
  tokenId?: number | string;
  postType?: string | null;
  isHidden?: boolean;
  contentRating?: string | null;
  imageUrls?: string[] | null;
}

export function cardMotionOf(post: MotionPost | null | undefined, gated: boolean, urls: {
  video: (tokenId: number | string) => string | undefined;
  picture: (path: string) => string | undefined;
}): CardMotion | null {
  if (!post || gated || post.isHidden || post.tokenId == null) return null;
  if (post.contentRating && post.contentRating !== 'safe') return null;
  if (post.postType === 'video' || post.postType === 'short') {
    const url = urls.video(post.tokenId);
    return url ? { kind: 'video', url } : null;
  }
  const first = post.imageUrls?.[0];
  if (!first || !/\.gif(\?|$)/i.test(first)) return null;
  const url = urls.picture(first);
  return url ? { kind: 'gif', url } : null;
}

/** One go of a card: the whole of a short clip, the opening of a long one. */
export const CARD_MOTION_MS = 8000;

// Cards take turns, so a full grid never starts twenty videos at once.
const MAX_AT_ONCE = 3;
let playing = 0;
const waiting: Array<() => void> = [];

/** Calls `start` when there is room. The answer gives the place back, also while still waiting. */
export function takeCardTurn(start: () => void): () => void {
  let state: 'waiting' | 'playing' | 'done' = 'waiting';
  const go = () => {
    state = 'playing';
    playing++;
    start();
  };
  if (playing < MAX_AT_ONCE) go();
  else waiting.push(go);
  return () => {
    if (state === 'waiting') {
      const at = waiting.indexOf(go);
      if (at >= 0) waiting.splice(at, 1);
    } else if (state === 'playing') {
      playing--;
      waiting.shift()?.();
    }
    state = 'done';
  };
}
