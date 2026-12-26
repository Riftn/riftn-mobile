/**
 * Flips to true the moment the boot preloader starts to lift (App.tsx →
 * beginReveal).
 *
 * Surfaces that mount underneath the preloader read this to suppress their
 * one-shot entrance choreography: played while covered, it finishes unseen
 * and the user catches only its tail end as movement right on top of the
 * reveal — exactly what the covered mount exists to prevent. Remounts later
 * in the session (auth stack replace, sign-out/in) happen after the flag is
 * set and keep their entrance.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { settleMinimalLaunch } from "./minimalBootGuard";

export let bootRevealed = false;

export function markBootRevealed(): void {
  bootRevealed = true;
  // The app made it on screen, so this launch's theme is known good.
  settleMinimalLaunch();
}

/**
 * True once the launch cover's lift animation is running on the native side
 * (or the cover is gone). Until then JavaScript still has to measure the dock
 * target and start that animation, so work nobody can see yet (the feed's
 * off-screen rows) waits for this instead of holding the logo up.
 */
let launchMotionStarted = false;
let launchMotionAt = 0;
const motionListeners = new Set<() => void>();

export function markLaunchMotionStarted(): void {
  if (launchMotionStarted) return;
  launchMotionStarted = true;
  launchMotionAt = Date.now();
  motionListeners.forEach(listener => listener());
}

const subscribeMotion = (listener: () => void) => {
  motionListeners.add(listener);
  return () => { motionListeners.delete(listener); };
};
const readMotion = () => launchMotionStarted;

export function useLaunchMotionStarted(): boolean {
  return useSyncExternalStore(subscribeMotion, readMotion, readMotion);
}

const launchOver = (afterMs: number) => launchMotionStarted && Date.now() - launchMotionAt >= afterMs;

/**
 * False until the first screen has been in view for `afterMs`, then true for
 * the rest of the session. For parts nobody can see at launch (the closed
 * menu, the feed tabs beside the open one): built together with the first
 * screen, they held the logo up. Anything mounted later in the session is not
 * held back.
 */
export function useAfterLaunch(afterMs: number): boolean {
  const started = useLaunchMotionStarted();
  const [over, setOver] = useState(() => launchOver(afterMs));
  useEffect(() => {
    if (over || !started) return;
    const timer = setTimeout(() => setOver(true), Math.max(0, launchMotionAt + afterMs - Date.now()));
    return () => clearTimeout(timer);
  }, [over, started, afterMs]);
  return over;
}

export function __resetLaunchMotionForTests(): void {
  launchMotionStarted = false;
  launchMotionAt = 0;
  motionListeners.clear();
}
