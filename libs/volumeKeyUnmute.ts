import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { addVolumeKeyListener } from "../modules/media-bridge";
import { setMutedState } from "./videoMutedState";
import { getVolume, setVolume } from "./video-preferences";
import { visualActivity } from "./visualActivity";

/**
 * Pressing the phone's volume-up key unmutes the video on screen, the way
 * every other video app behaves. Before this the press only raised the
 * system volume while the player stayed muted, so nothing was heard.
 *
 * One native subscription for the whole app. A focused live room handles
 * sound locally. Otherwise each mounted player registers a handler that
 * unmutes itself if it is the one playing. The shared mute
 * choice is cleared as well, so the next video starts with sound and the
 * surfaces that read it (Shorts) follow straight away.
 */
const handlers = new Set<() => void>();
const liveRooms = new Set<() => void>();
let unsubscribe: (() => void) | null = null;

function onVolumeUp() {
  // Let the system change output volume without unmuting an obscured video.
  if (visualActivity.isStoryViewerOpen()) return;
  console.log("[volume-keys] volume up");
  setMutedState(false);
  // A video's own level dragged to the bottom is a mute too (the speaker
  // shows muted at level 0), and players follow this level as it changes.
  try { if (getVolume() === 0) setVolume(0.8); } catch {}
  handlers.forEach((fn) => {
    try { fn(); } catch {}
  });
}

function retain(fn: () => void, group = handlers): () => void {
  group.add(fn);
  if (!unsubscribe) {
    unsubscribe = addVolumeKeyListener((direction, hardwareKey) => {
      if (direction !== "up") return;
      // A live room owns its own sound. Never change the feed underneath it.
      if (!liveRooms.size) return onVolumeUp();
      if (liveRooms.size === 1 && hardwareKey && Platform.OS === "android" &&
          AppState.currentState === "active" && liveAllowed()) liveRooms.forEach(play => play());
    });
  }
  return () => {
    group.delete(fn);
    if (!handlers.size && !liveRooms.size && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

const liveAllowed = () => visualActivity.isLiveRoomAllowed() && visualActivity.isVisualActive();

/** A temporary playback override. It must not follow the viewer into the mini player. */
export function useLiveVolumeUp(focusedLive: boolean, mutedViewer: boolean, playing: () => boolean) {
  const allowed = useSyncExternalStore(visualActivity.subscribe, liveAllowed, () => false);
  const eligible = focusedLive && mutedViewer && allowed;
  const [audible, setAudible] = useState(false);
  const canPlay = useRef(playing);
  canPlay.current = () => eligible && playing();
  useLayoutEffect(() => {
    if (!focusedLive) return;
    return retain(() => {
      if (canPlay.current()) setAudible(true);
    }, liveRooms);
  }, [focusedLive]);
  useLayoutEffect(() => {
    if (!eligible) setAudible(false);
  }, [eligible]);
  return { audible: eligible && audible, clear: () => setAudible(false) };
}

/** Calls `unmute` when volume up is pressed, while the component is mounted. */
export function useVolumeUpUnmute(unmute: () => void, enabled = true): void {
  const ref = useRef(unmute);
  ref.current = unmute;
  useEffect(() => {
    if (!enabled) return;
    return retain(() => ref.current());
  }, [enabled]);
}

/** Keeps the listener alive app-wide so Shorts and any player on screen hear it. */
export function useVolumeUpUnmuteRoot(): void {
  useEffect(() => retain(() => {}), []);
}
