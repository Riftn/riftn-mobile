/**
 * The like / love you get from double and triple tapping a post's media is
 * drawn on one layer at the root of the app (TapReactionLayer), not inside the
 * media it was tapped on. Drawn in place it was cut by the video box's rounded
 * edge and covered by the player's own top bar and buttons; from the root it
 * floats over all of them, and a little past the card's edge.
 *
 * Positions are window coordinates (`pageX` / `pageY` of the tap).
 */
import { reactionMeta, type PostReaction } from "./reactions";
import { getAppPrefs } from "../hooks/useAppPrefs";

/** Double tap sends the reaction picked in Settings, triple tap sends love. */
export type TapBurstReaction = PostReaction;

/** What a double tap on a post sends (Settings > Appearance), the heart by default. */
export function doubleTapReaction(): PostReaction {
  return getAppPrefs().doubleTapReaction;
}

/**
 * What a double tap on a chat message sends: the same Settings pick, as its
 * emoji. Rooms that only take a short set (Public Chat, groups) fall back to
 * the heart when the pick is not one of theirs.
 */
export function chatDoubleTapEmoji(allowed?: readonly string[]): string {
  const emoji = reactionMeta(doubleTapReaction()).emoji;
  return allowed && !allowed.includes(emoji) ? "❤️" : emoji;
}

const HEART_TILTS = [-45, -30, -15, 15, 30, 45];
let lastTilt = 0;
/** How far the next tap's heart leans, in degrees. Never the same twice in a row. */
export function nextHeartTilt(): number {
  const next = HEART_TILTS.filter((tilt) => tilt !== lastTilt);
  lastTilt = next[Math.floor(Math.random() * next.length)];
  return lastTilt;
}

export interface TapBurst {
  reaction: TapBurstReaction;
  x: number;
  y: number;
}

type Listener = (burst: TapBurst) => void;
const listeners = new Set<Listener>();

export function subscribeTapBursts(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** False when no layer is mounted, so the caller can draw its own fallback. */
export function showTapBurst(reaction: TapBurstReaction, x: number, y: number): boolean {
  if (!listeners.size || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  listeners.forEach((listener) => listener({ reaction, x, y }));
  return true;
}
