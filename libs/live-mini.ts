/**
 * The live you minimised.
 *
 * A live keeps playing after you leave its screen: as a small window you can
 * drag to any corner, as a listen bar above the menu (sound only), or
 * unseen while the app is in the background. One live at a time; opening
 * another live, or any other sound, closes it.
 *
 * The full viewer hands over its audience seat (`release`), so minimising
 * never shows the creator a leave and a join.
 */

import type { VideoPlayer } from 'expo-video';
import type { LiveStreamRef } from './live-ingest';

export type LiveMiniMode = 'video' | 'listen' | 'away';

export interface LiveMini {
  streamId: string;
  /** HLS ladder for this phone (AAC copy on iPhone). */
  url: string;
  /**
   * The same live at the other weight: the full stream while `url` is the light
   * copy, the light copy while it is the full one. The window moves to it when
   * `url` gives no picture.
   */
  otherUrl?: string | null;
  title: string;
  host: string;
  avatar?: string;
  /** What opens the full viewer again. */
  params: Record<string, any>;
  mode: LiveMiniMode;
  muted?: boolean;
  paused?: boolean;
  /** Go straight to the phone's floating window once the picture is up. */
  float: boolean;
  /** The audience seat handed over by the viewer, if any. */
  release?: (() => void) | null;
  /** Counts the viewer as watching (signed in, not the creator). */
  countsAsViewer: boolean;
  /**
   * iPhone: this live over WebRTC. The small window shows it until its own HLS
   * player runs steadily, and again if that player stops, so it is never an
   * empty box while a cold HLS copy starts up, stalls or is refused.
   */
  webrtc?: LiveStreamRef | null;
  /** The viewer was showing it over WebRTC, so the small window starts there. */
  webrtcOnScreen?: boolean;
}

let current: LiveMini | null = null;
let player: VideoPlayer | null = null;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => { version++; listeners.forEach(listener => listener()); };

export const getLiveMini = () => current;
export const liveMiniOwnsPlayer = (url: string | null | undefined) => !!url && current?.url === url;
/** The broadcast behind a live's address, whichever of its copies it names. */
const broadcastOf = (url: string | null | undefined) => url?.replace(/-(?:lo|aac)(?=\/[^/]+\.m3u8)/, "");
/** Whether the small window shows this live, in any of its copies. */
export const liveMiniShows = (url: string | null | undefined) => !!url && broadcastOf(current?.url) === broadcastOf(url);
export const getLiveMiniVersion = () => version;
export const subscribeLiveMini = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function openLiveMini(next: Omit<LiveMini, 'float' | 'release'> & { float?: boolean; release?: (() => void) | null }): void {
  if (current && (current.streamId !== next.streamId || current.url !== next.url)) closeLiveMini();
  if (current) {
    // Same live again (the viewer went away a second time): keep the seat.
    const keep = current.release;
    if (next.release && next.release !== keep) next.release();
    current = { ...current, ...next, float: !!next.float, release: keep };
  } else {
    current = { ...next, float: !!next.float, release: next.release ?? null };
  }
  notify();
}

export function setLiveMiniMode(mode: LiveMiniMode, float = false): void {
  if (!current || (current.mode === mode && current.float === float)) return;
  current = { ...current, mode, float };
  notify();
}

export function setLiveMiniMuted(muted: boolean): void {
  if (!current || !!current.muted === muted) return;
  current = { ...current, muted };
  notify();
}

/**
 * Puts the sound back after a WebRTC picture closes. On iPhone the app has one
 * audio session, and WebRTC switches it off when its last sound track goes:
 * the small window's own player then kept its picture and lost its sound.
 * Setting `muted` makes expo-video claim the session again, also when the
 * value does not change. The close lands a moment after it is asked for, so
 * this is done more than once.
 */
export const SOUND_BACK_MS = [250, 1000, 2500, 5000];
export function keepLiveMiniSound(player: VideoPlayer, url: string): () => void {
  const timers = SOUND_BACK_MS.map(ms => setTimeout(() => {
    if (!liveMiniOwnsPlayer(url) || current?.muted) return;
    try { if (player.playing) player.muted = false; } catch {}
  }, ms));
  return () => timers.forEach(clearTimeout);
}

/** How often the small window looks at its own player, and how many looks decide. */
export const STEADY_CHECK_MS = 1000;
const STEADY_LOOKS = 4;

/**
 * Whether the small window's HLS player can carry the live by itself. One frame
 * proves nothing: a slow broadcast shows one and then loads for good. It has to
 * move on several looks in a row, and stand still as long to lose it again.
 */
export function trackSteadyPlayback() {
  let last: number | null = null;
  let run = 0;
  let steady = false;
  return (time: number, playing: boolean): { steady: boolean; stuck: boolean } => {
    const moved = playing && last != null && time !== last;
    last = time;
    run = moved ? Math.max(1, run + 1) : Math.min(-1, run - 1);
    if (run >= STEADY_LOOKS) steady = true;
    else if (run <= -STEADY_LOOKS) steady = false;
    return { steady, stuck: run <= -STEADY_LOOKS };
  };
}

export function setLiveMiniPlayer(url: string, next: VideoPlayer): void {
  if (liveMiniOwnsPlayer(url)) player = next;
}

/** `from` gives no picture: go on with the other copy of the same live. */
export function swapLiveMiniCopy(from: string): void {
  if (!current?.otherUrl || current.url !== from) return;
  try { player?.pause(); } catch {}
  player = null;
  current = { ...current, url: current.otherUrl, otherUrl: from };
  notify();
}

/** Hands the audience seat back to a viewer that is taking over again. */
export function takeLiveMiniSeat(streamId: string): (() => void) | null {
  if (!current || current.streamId !== streamId) return null;
  const seat = current.release ?? null;
  current = { ...current, release: null };
  return seat;
}

/** Swaps in a fresh seat (after a reconnect) and gives up the old one. */
export function setLiveMiniSeat(streamId: string, seat: (() => void) | null): void {
  if (!current || current.streamId !== streamId) { try { seat?.(); } catch {} return; }
  const old = current.release;
  current = { ...current, release: seat };
  if (old && old !== seat) { try { old(); } catch {} }
}

function finishLiveMini(handBack: boolean): void {
  if (!current) return;
  const closing = current;
  current = null;
  if (!handBack) {
    try { player?.pause(); } catch {}
    try { if (player) player.muted = true; } catch {}
  }
  player = null;
  try { closing.release?.(); } catch {}
  notify();
}

export function closeLiveMini(): void {
  finishLiveMini(false);
}

/** The full viewer of this live is taking over the same decoder. */
export function handBackLiveMiniPlayer(streamId: string, url: string | null): void {
  finishLiveMini(current?.streamId === streamId && current.url === url);
}

/** Closes it unless it is this stream (a viewer for the same live hands over itself). */
export function closeOtherLiveMini(streamId: string | null | undefined): void {
  if (current && current.streamId !== streamId) closeLiveMini();
}
