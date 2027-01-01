import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { claimPostMedia, ownsPostMedia, postMediaSession } from '../libs/post-media-session';
import { bindQualityMaster } from '../libs/video-quality';
import { replaceVideoSource } from '../libs/video-source';
import { shareAudioWhenSilent } from '../libs/videoAudioMixing';

export function usePostVideoPlayer(url: string | null | undefined, setup: (player: VideoPlayer) => void, deferSource = false, priority = false) {
  const token = useRef({}).current;
  const privateKey = useRef(`empty:${Math.random()}`).current;
  const key = url ? `video:${url}` : privateKey;
  const session = useMemo(() => postMediaSession<VideoPlayer>(key, player => {
    try { player.timeUpdateEventInterval = 0; player.pause(); player.release(); } catch {}
  }), [key]);
  if (!session.value) {
    session.loadedSource = deferSource ? null : url || null;
    session.value = createVideoPlayer(session.loadedSource);
    shareAudioWhenSilent(session.value);
    bindQualityMaster(session.value, url);
    setup(session.value);
  }
  const [, refresh] = useState(0);
  useLayoutEffect(() => {
    const notify = () => refresh(version => version + 1);
    session.listeners.add(notify);
    const release = claimPostMedia(key, session, token, priority);
    return () => { session.listeners.delete(notify); release(); };
  }, [key, session, token, priority]);
  const ownsPlayer = useCallback(() => ownsPostMedia(session, token), [session, token]);
  const active = ownsPlayer();
  useEffect(() => {
    if (deferSource || !ownsPlayer() || session.loadedSource === (url || null)) return;
    session.loadedSource = url || null;
    // iPhone: hand AVPlayer the item at once. replaceAsync first loads the
    // asset's duration and track info over its own connection and only then
    // builds the item, which loads it all again: seconds on 4G before a feed
    // preview could even start buffering (the Shorts viewer measured 4.5 s).
    void replaceVideoSource(session.value!, url || null, { immediate: true }).catch(() => { session.loadedSource = null; });
  }, [deferSource, url, session, ownsPlayer, active]);
  return { player: session.value, session, ownsPlayer, active };
}
