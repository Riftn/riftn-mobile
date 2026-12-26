import { useSyncExternalStore } from 'react';
import { Image, Platform } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { afterListsQuiet } from './scrollActivity';

/**
 * The frosted copy of the theme wallpaper that feed cards paint behind
 * themselves. The backdrop WebView posts it (libs/backdropFrostScript.ts);
 * every card reads the same picture, so there is one blur for the whole feed
 * instead of a live blur per card (Android has no cheap live blur, and a 3D
 * scene already shares the GPU with a fling).
 *
 * Kill switch: FROST_ENABLED = false puts every card back on its plain tint.
 */
export const FROST_ENABLED = true;

/** `cover`: the picture keeps its own shape and fills the backdrop like the
 *  wallpaper it was made from (Winter's still painting); default stretches. */
export type FrostFit = 'stretch' | 'cover';
export type Frost = { uri: string; width: number; height: number; fit?: FrostFit } | null;

let frost: Frost = null;
let size = { width: 0, height: 0 };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** Bumped every frame while a feed moves, so each card re-reads its spot. */
export const frostClock = makeMutable(0);

// The clock costs a frame callback for as long as a feed moves, so it only
// runs while something on screen reads it.
let clockReaders = 0;
export const isFrostClockRead = () => clockReaders > 0;
/** Mount effect of a picture that follows the clock. */
export function readFrostClock(): () => void {
  if (++clockReaders === 1) notify();
  return () => {
    if (--clockReaders === 0) notify();
  };
}

let cameAt = -Infinity;
/** True for the panes that get their first picture now: they fade it in over
 *  their plain tint. A pane that opens later has its glass from the start. */
export const frostJustCame = () => Date.now() - cameAt < 400;

let shown = 0;
let cancelShow: (() => void) | undefined;

/**
 * A new copy of the same wallpaper, for every card on screen.
 *
 * Android empties a picture's view the moment its source changes and fills it
 * once the new one is decoded, so all cards blinked together with every copy.
 * Asking for its size decodes it into the picture cache first, and the cards
 * then take it in one frame. They never do so while a list moves.
 */
export function showBackdropFrost(uri: string): void {
  const turn = ++shown;
  cancelShow?.();
  const show = () => {
    if (turn !== shown) return;
    if (!frost) {
      cameAt = Date.now();
      return setBackdropFrost(uri);
    }
    cancelShow = afterListsQuiet(() => setBackdropFrost(uri));
  };
  if (Platform.OS === 'android') Image.getSize(uri, show, show);
  else show();
}

export function setBackdropFrost(uri: string | null, fit?: FrostFit): void {
  // A theme that leaves or sets its own picture also drops a copy still on its way.
  shown++;
  cancelShow?.();
  cancelShow = undefined;
  const next: Frost = FROST_ENABLED && uri && size.width > 0 ? { uri, ...size, ...(fit ? { fit } : {}) } : null;
  if (next?.uri === frost?.uri && next?.width === frost?.width && next?.height === frost?.height && next?.fit === frost?.fit) return;
  frost = next;
  notify();
}

/** The backdrop's own size: the picture covers exactly this area. */
export function setBackdropFrostSize(width: number, height: number): void {
  if (width === size.width && height === size.height) return;
  size = { width, height };
  if (frost) { frost = { ...frost, width, height }; notify(); }
}

export function subscribeBackdropFrost(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getBackdropFrost(): Frost {
  return frost;
}

export function useBackdropFrost(): Frost {
  return useSyncExternalStore(subscribeBackdropFrost, getBackdropFrost, getBackdropFrost);
}

/** `rgba(r,g,b,a)` with its alpha scaled, for the veil over the frost. */
export function scaleAlpha(color: unknown, factor: number): string | undefined {
  if (typeof color !== 'string') return undefined;
  const m = color.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (!m) return color;
  const a = m[4] === undefined ? 1 : parseFloat(m[4]);
  return `rgba(${m[1]},${m[2]},${m[3]},${Math.round(a * factor * 1000) / 1000})`;
}
