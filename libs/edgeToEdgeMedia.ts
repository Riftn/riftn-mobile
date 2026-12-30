import { useSyncExternalStore } from "react";
import { ScreenNames } from "../navigation/ScreenNames";

/** The screens whose picture runs up behind the status bar. */
const EDGE_TO_EDGE_ROUTES: readonly string[] = [
  ScreenNames.ShortsViewer, ScreenNames.StoryViewer, ScreenNames.LiveViewer, ScreenNames.ImageFeed,
];

export const isEdgeToEdgeRoute = (name: string | undefined) => !!name && EDGE_TO_EDGE_ROUTES.includes(name);

/**
 * Whether a full-bleed media screen (Shorts viewer, image feed) is on top.
 * App drops the window's top safe-area edge for it, which would also pull the
 * screen underneath up under the status bar. That screen shows through the
 * viewer during a drag to close, so it pads itself back down by the same
 * amount and stays exactly where it was left.
 */
let current = false;
const listeners = new Set<() => void>();

export function setEdgeToEdgeMedia(next: boolean) {
  if (next === current) return;
  current = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useEdgeToEdgeMedia() {
  return useSyncExternalStore(subscribe, () => current, () => false);
}

/**
 * iPhone, Scroller theme: the page stack runs up behind the clock the whole
 * time, as it does on Android, so Home's videos reach the top of the screen.
 * Held for as long as the theme is on, not only while Home is open: handing
 * the strip over with every page change moved the page under it.
 */
let underClock = false;
const underClockListeners = new Set<() => void>();

export function setStackUnderClock(next: boolean) {
  if (next === underClock) return;
  underClock = next;
  underClockListeners.forEach(listener => listener());
}

function subscribeUnderClock(listener: () => void) {
  underClockListeners.add(listener);
  return () => { underClockListeners.delete(listener); };
}

export function useStackUnderClock() {
  return useSyncExternalStore(subscribeUnderClock, () => underClock, () => false);
}
