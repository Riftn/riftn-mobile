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
