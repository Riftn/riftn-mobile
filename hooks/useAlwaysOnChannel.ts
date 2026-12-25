import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { VideoPlayer } from "expo-video";
import { canStartVideo, isPictureInPicturePlayer } from "../libs/pictureInPicture";

/** Stopped longer than this and the channel is opened again: resuming would show old pictures, or none. */
const REOPEN_AFTER_MS = 8000;

/**
 * A TV channel that comes back by itself. The phone stops a silent player in
 * the background (and iOS never starts it again), and a screen opened on top
 * makes it wait. Back in view it plays, and after a longer stop, or when the
 * stream died meanwhile, it is opened again so it is live.
 *
 * Returns whether the channel is in view right now, read when called: an error
 * while away is not the channel's fault.
 */
export function useAlwaysOnChannel(player: VideoPlayer, focused: boolean, reopen: () => void): () => boolean {
  const stoppedAt = useRef<number | null>(null);
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const reopenRef = useRef(reopen);
  reopenRef.current = reopen;

  useEffect(() => {
    stoppedAt.current = null;
    const sub = player.addListener("playingChange", ({ isPlaying }) => {
      stoppedAt.current = isPlaying ? null : Date.now();
    });
    return () => sub.remove();
  }, [player]);

  const wake = useCallback(() => {
    try {
      if (!canStartVideo(player)) return;
      const stopped = stoppedAt.current;
      if (player.status === "error" || (!player.playing && stopped !== null && Date.now() - stopped > REOPEN_AFTER_MS)) {
        reopenRef.current();
      } else if (!player.playing) {
        player.play();
      }
    } catch {
      // Player already released.
    }
  }, [player]);

  // Another screen on top: the channel waits, unless it is in picture-in-picture.
  useEffect(() => {
    if (focused) { wake(); return; }
    try {
      if (!isPictureInPicturePlayer(player)) player.pause();
    } catch {
      // Player already released.
    }
  }, [focused, player, wake]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && focusedRef.current) wake();
    });
    return () => sub.remove();
  }, [wake]);

  return useCallback(() => focusedRef.current && AppState.currentState === "active", []);
}
