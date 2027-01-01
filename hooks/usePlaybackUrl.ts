import { accessMaster, qualityMaster } from '../libs/quality-master';
import { hasHlsFailed, useHlsFallback } from '../libs/hls-fallback';
import { lowLadderUrl } from '../libs/low-ladder';
import { useAutoplayHeld } from './useDataSaver';
import { getPlaybackUrl, getVideoUrl } from '../libs/misc';
import { hasPostVideoSession } from '../libs/post-media-session';

type PlayablePost = Parameters<typeof getPlaybackUrl>[0];

/**
 * A new post is first listed with only its MP4; its HLS ladder shows up on a
 * later refresh of the list. Players are keyed by this address, so moving to
 * the ladder while the MP4 was on screen swapped the player and the clip began
 * again. While a player holds the MP4 the post stays on it.
 *
 * With Data saver on, a post that has a ladder plays its smallest quality.
 */
export function steadyPlaybackUrl(post: PlayablePost, saveData = false): string | undefined {
  const mp4 = getVideoUrl(post?.tokenId);
  if (hasPostVideoSession(mp4)) return mp4;
  return (saveData && lowLadderUrl(post?.hlsUrl)) || getPlaybackUrl(post);
}

/** The address a post's player loads, steady for as long as it is playing. */
export function usePlaybackUrl(post: PlayablePost): string | undefined {
  const saveData = useAutoplayHeld();
  return useHlsFallback(() => steadyPlaybackUrl(post, saveData));
}

// Never consult a public fallback when the authorized master is unavailable.
export function useAuthorizedPlayback(access?: { hlsPath?: string; url: string }) {
  const saveData = useAutoplayHeld();
  const master = accessMaster(access?.hlsPath);
  const ladder = master && saveData ? qualityMaster(master, 'low') : master;
  return useHlsFallback(() => ladder && !hasHlsFailed(ladder) ? ladder : access?.url);
}
