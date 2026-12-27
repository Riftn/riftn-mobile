import { useHlsFallback } from '../libs/hls-fallback';
import { getPlaybackUrl, getVideoUrl } from '../libs/misc';
import { hasPostVideoSession } from '../libs/post-media-session';

type PlayablePost = Parameters<typeof getPlaybackUrl>[0];

/**
 * A new post is first listed with only its MP4; its HLS ladder shows up on a
 * later refresh of the list. Players are keyed by this address, so moving to
 * the ladder while the MP4 was on screen swapped the player and the clip began
 * again. While a player holds the MP4 the post stays on it.
 */
export function steadyPlaybackUrl(post: PlayablePost): string | undefined {
  const mp4 = getVideoUrl(post?.tokenId);
  return hasPostVideoSession(mp4) ? mp4 : getPlaybackUrl(post);
}

/** The address a post's player loads, steady for as long as it is playing. */
export function usePlaybackUrl(post: PlayablePost): string | undefined {
  return useHlsFallback(() => steadyPlaybackUrl(post));
}
