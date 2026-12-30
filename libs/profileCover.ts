/**
 * Android: whatever a profile opens (a page, a live, a video) comes up under
 * it. The profile is drawn over the navigator, and it used to fade at the tap,
 * while the page it had been opened over was all there was behind it: that
 * page, usually Home, flashed until the new one was up. The profile now stays
 * solid until the new page is in place, and only then fades off it. That page
 * arrives without a move of its own meanwhile, since nobody can see one.
 */
let covering = false;
const listeners = new Set<() => void>();

export const isProfileCovering = () => covering;

export function beginProfileCover() {
  covering = true;
}

export function endProfileCover() {
  if (!covering) return;
  covering = false;
  listeners.forEach((listener) => listener());
}

/** Told when the profile may go. Returns the unsubscribe. */
export function onProfileCoverEnd(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * Android: what a profile opened is about to go. The profile covers it first
 * and the page or viewer is taken away underneath, out of sight. Letting it leave
 * while the profile came in left the page under both showing: the navigator
 * drops the viewer before the profile has got to the bottom.
 */
const leaving = new Set<(routeKey: string) => boolean>();
let takeAway: (() => void) | null = null;
let takeAwayTimer: ReturnType<typeof setTimeout> | undefined;
/** Longer than the profile takes to cover the screen, for when it never says so. */
const COVER_WAIT_MS = 700;

/** True when a profile is coming over it: `leave` is then called once it has. */
export function notifyViewerLeaving(routeKey: string, leave: () => void): boolean {
  // Back pressed again meanwhile: the viewer is already on its way.
  if (takeAway) return true;
  let covers = false;
  leaving.forEach((listener) => { if (listener(routeKey)) covers = true; });
  if (!covers) return false;
  takeAway = leave;
  takeAwayTimer = setTimeout(viewerCovered, COVER_WAIT_MS);
  return true;
}

/** The profile is over the viewer (or is not coming after all). */
export function viewerCovered() {
  clearTimeout(takeAwayTimer);
  const leave = takeAway;
  takeAway = null;
  leave?.();
}

/** The listener answers whether it is bringing a profile back over the viewer. */
export function onViewerLeaving(listener: (routeKey: string) => boolean) {
  leaving.add(listener);
  return () => { leaving.delete(listener); };
}
