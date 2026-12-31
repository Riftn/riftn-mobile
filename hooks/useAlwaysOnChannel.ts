import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { VideoPlayer } from "expo-video";
import { canStartVideo, isPictureInPicturePlayer } from "../libs/pictureInPicture";

/** Stopped longer than this and the channel is opened again: resuming would show old pictures, or none. */
const REOPEN_AFTER_MS = 8000;

/** How often a watched channel is checked for a picture that stands still. */
const CHECK_MS = 4000;
/** Slow streams need time to open: each reopen in a row waits longer for the next. */
const MAX_WAIT_MS = 60_000;

/**
 * A TV channel that comes back by itself. The phone stops a silent player in
 * the background (and iOS never starts it again), and a screen opened on top
 * makes it wait. Back in view it plays, and after a longer stop, or when the
 * stream died meanwhile, it is opened again so it is live. A stream that ends
 * or freezes while it is being watched is opened again as well: many stop after
 * ten minutes or so and only need a fresh start.
 *
 * Returns whether the channel is in view right now, read when called: an error
 * while away is not the channel's fault.
 */
export function useAlwaysOnChannel(player: VideoPlayer, focused: boolean, reopen: () => void, mayBePaused = false): () => boolean {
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
    const end = player.addListener("playToEnd", () => reopenRef.current());
    return () => { sub.remove(); end.remove(); };
  }, [player]);

  // Full screen has a pause button of its own: a picture paused there stays paused.
  const pausable = useRef(mayBePaused);
  pausable.current = mayBePaused;
  useEffect(() => {
    let wait = REOPEN_AFTER_MS;
    let seen = -1;
    let movedAt = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      try {
        const time = player.currentTime;
        if (time !== seen) {
          seen = time;
          movedAt = now;
          if (player.playing) wait = REOPEN_AFTER_MS;
          return;
        }
        const watched = AppState.currentState === "active" && focusedRef.current;
        // An error has its own way back, and a channel that never started its own screen.
        if (!watched || player.status === "error" || !canStartVideo(player) || !(time > 0 || wait > REOPEN_AFTER_MS)) { movedAt = now; return; }
        if (!player.playing && player.status === "readyToPlay" && pausable.current) { movedAt = now; return; }
        if (now - movedAt < wait) return;
        movedAt = now;
        wait = Math.min(wait * 2, MAX_WAIT_MS);
        reopenRef.current();
      } catch {
        // Player already released.
      }
    }, CHECK_MS);
    return () => clearInterval(timer);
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
