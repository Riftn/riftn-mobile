import { useEffect, useRef } from 'react';
import type { VideoPlayer } from 'expo-video';
import { replaceVideoSource } from '../libs/video-source';

/**
 * How long a neighbour waits after the pager lands before it loads. The pager
 * only lands once per swipe, so this just skips a short flicked straight past;
 * at 400ms a fast flicker reached the next short before it had started loading.
 */
export const NEIGHBOUR_LOAD_DELAY_MS = 120;

/**
 * A shared player is emptied only once its cell has been out of range this
 * long. A list that changes under the viewer puts the clip on screen out of
 * range for a single render, and emptying it there restarted it from zero.
 */
export const SHARED_EMPTY_DELAY_MS = 300;

/** Keep one player per cell and cancel preloading of quickly passed pages. */
export function useSettledVideoSource(
  player: Pick<VideoPlayer, 'replaceAsync'> & Partial<Pick<VideoPlayer, 'replace'>>,
  source: string | null,
  active: boolean,
  onReady: () => void,
  onError?: () => void,
  sharedSource?: { loadedSource?: string | null; claims?: readonly object[] },
  /** Attach the item at once (see replaceVideoSource). */
  immediate = false,
  // Shorts already gates warm neighbours on playback of the current clip.
  neighbourDelayMs = NEIGHBOUR_LOAD_DELAY_MS,
) {
  const loaded = useRef<string | null>(sharedSource?.loadedSource ?? null);
  const latest = useRef({ source, active, onReady, onError });
  latest.current = { source, active, onReady, onError };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    // The shared record wins over this cell's own note: another surface on the
    // same clip may have loaded or emptied the player since.
    if (sharedSource) loaded.current = sharedSource.loadedSource ?? null;
    if (loaded.current === source) return;
    const load = () => {
      loaded.current = source;
      if (sharedSource) sharedSource.loadedSource = source;
      replaceVideoSource(player, source, { immediate }).then(() => {
        if (mounted.current && source && latest.current.source === source && latest.current.active) {
          latest.current.onReady();
        }
      }).catch(() => {
        if (loaded.current === source) loaded.current = null;
        if (sharedSource?.loadedSource === source) sharedSource.loadedSource = null;
        if (mounted.current && latest.current.source === source && latest.current.active) latest.current.onError?.();
      });
    };
    if (!source && sharedSource) {
      const timer = setTimeout(() => {
        // Another screen or cell still shows this clip: it is not ours to empty.
        if ((sharedSource.claims?.length ?? 0) <= 1) load();
      }, SHARED_EMPTY_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (!source || active || neighbourDelayMs === 0) { load(); return; }
    const timer = setTimeout(load, neighbourDelayMs);
    return () => clearTimeout(timer);
  }, [player, source, active, immediate, neighbourDelayMs, sharedSource]);
}
