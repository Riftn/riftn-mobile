import type { VideoPlayer } from 'expo-video';

/**
 * Where a clip is, without asking a player that has nothing loaded.
 *
 * On Android `player.currentTime` stops JavaScript until the drawing thread
 * answers. While a page is being put on the screen that took up to a second,
 * and every video card asked as it was set up. Nothing loaded is always 0.
 *
 * Anything that asks again and again must listen to `timeUpdate` instead: the
 * time comes along with the event and costs nothing.
 */
export function placeOf(player: Pick<VideoPlayer, 'status' | 'currentTime'>): number {
  return player.status === 'idle' ? 0 : player.currentTime;
}

const told = new WeakMap<object, { at: number; when: number }>();
/** Older than this, the player has gone quiet and is asked after all. */
const FRESH_MS = 1500;

/** Hand on the time that came with a player's `timeUpdate`. */
export function tellPlace(player: object, at: number): void {
  told.set(player, { at, when: Date.now() });
}

/** The time as the player last told it, or by asking when it has been quiet. For watchers that look every moment. */
export function toldPlace(player: Pick<VideoPlayer, 'currentTime'> & { status?: VideoPlayer['status'] }): number {
  const last = told.get(player);
  return last && Date.now() - last.when < FRESH_MS ? last.at : player.status === 'idle' ? 0 : player.currentTime;
}
