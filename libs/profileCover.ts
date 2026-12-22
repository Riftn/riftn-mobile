/**
 * Android: a live or a video opened from a profile comes up under it. The
 * profile is drawn over the navigator, and it used to fade at the tap, while
 * the page it had been opened over was all there was behind it: that page
 * flashed until the live had slid up. The profile now stays solid until the
 * live is in place, and only then fades off it. The live arrives without a
 * slide of its own meanwhile, since nobody can see one.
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
 * Android: a viewer opened from a profile is about to go. Told before the
 * navigator pops it, so the profile comes back in the same render as the pop
 * and the page under both never shows.
 */
const leaving = new Set<(routeKey: string) => void>();

export function notifyViewerLeaving(routeKey: string) {
  leaving.forEach((listener) => listener(routeKey));
}

export function onViewerLeaving(listener: (routeKey: string) => void) {
  leaving.add(listener);
  return () => { leaving.delete(listener); };
}

/** Viewers opened from a profile slide away downwards, which the profile's return follows. */
const fromProfile = new Set<string>();
export const isViewerFromProfile = (routeKey: string) => fromProfile.has(routeKey);
export const noteViewerFromProfile = (routeKey: string) => { fromProfile.add(routeKey); };
export const forgetViewerFromProfile = (routeKey: string) => { fromProfile.delete(routeKey); };
