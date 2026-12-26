import { isPictureInPicturePlayer, releaseAfterPictureInPicture } from './pictureInPicture';
import type { VideoPlayer } from 'expo-video';

/** Keeps a native media session alive while its visible surface changes. */
export interface PostMediaSession<T> {
  value: T | null;
  claims: object[];
  priorityOwner?: object;
  dispose: (value: T) => void;
  timer?: ReturnType<typeof setTimeout>;
  transferUntil: number;
  userPaused: boolean;
  loadedSource?: string | null;
  listeners: Set<() => void>;
  /** Set on the first claim. Only a session that was held and let go counts as parked. */
  claimed?: boolean;
  /** Order in which the last screen let go, and whether it was playing at that moment. */
  releasedAt?: number;
  releasedPlaying?: boolean;
}

const sessions = new Map<string, PostMediaSession<any>>();
const GRACE_MS = 2000;
// A player made while a card is being drawn has no claim until that card is on
// screen, and on a busy phone the two are more than the normal grace apart. It
// was released in between, and the card that then touched it vanished from Home.
const DRAWING_MS = 20000;
const MAX_PARKED = 2;
let trimTimer: ReturnType<typeof setTimeout> | undefined;
let releases = 0;

function disposeSession<T>(key: string, session: PostMediaSession<T>) {
  if (session.claims.length) return;
  if (isPictureInPicturePlayer(session.value)) {
    releaseAfterPictureInPicture(session.value as unknown as VideoPlayer, () => disposeSession(key, session));
    return;
  }
  clearTimeout(session.timer);
  // A session that already left the map (another one took its key) still owns
  // its native player. Skipping it here used to leave that decoder running
  // for the rest of the app session: after a long Shorts scroll the phone held
  // dozens of them, which is the heat, the stutter and the crackling sound.
  if (sessions.get(key) === session) sessions.delete(key);
  if (session.value) session.dispose(session.value);
  session.value = null;
}

function scheduleRelease<T>(key: string, session: PostMediaSession<T>) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => disposeSession(key, session), session.claimed ? GRACE_MS : DRAWING_MS);
  // A list that remounts lets go of every cell and claims them again in the
  // same pass. Trimming inside that pass released the clip on screen, which
  // then started over from zero, so wait until the new cells have claimed.
  trimTimer ??= setTimeout(trimParked, 0);
}

function trimParked() {
  trimTimer = undefined;
  // A session created by a render that has not committed yet has no claim so
  // far; evicting it would release a player its screen is about to use.
  const parked = [...sessions]
    .filter(([, item]) => !item.claims.length && item.value && item.claimed)
    .sort(([, a], [, b]) =>
      Number(!!a.releasedPlaying) - Number(!!b.releasedPlaying) || (a.releasedAt ?? 0) - (b.releasedAt ?? 0));
  for (const [key, session] of parked.slice(0, Math.max(0, parked.length - MAX_PARKED))) disposeSession(key, session);
}

export function postMediaSession<T>(key: string, dispose: (value: T) => void): PostMediaSession<T> {
  let session = sessions.get(key);
  if (!session) {
    session = { value: null, claims: [], dispose, transferUntil: 0, userPaused: false, listeners: new Set() };
    sessions.set(key, session);
    scheduleRelease(key, session);
  }
  return session;
}

export function claimPostMedia<T>(key: string, session: PostMediaSession<T>, token: object, priority = false): () => void {
  clearTimeout(session.timer);
  // Put a session that was dropped from the map back, so later lookups and
  // its own release find it instead of a second player for the same clip.
  if (!sessions.has(key)) sessions.set(key, session);
  session.claimed = true;
  session.claims.push(token);
  if (priority) session.priorityOwner = token;
  session.transferUntil = 0;
  session.listeners.forEach(fn => fn());
  return () => {
    const index = session.claims.indexOf(token);
    if (index >= 0) session.claims.splice(index, 1);
    if (session.priorityOwner === token) session.priorityOwner = undefined;
    session.listeners.forEach(fn => fn());
    if (session.claims.length) return;
    session.releasedAt = ++releases;
    try { session.releasedPlaying = !!(session.value as { playing?: boolean } | null)?.playing; } catch { session.releasedPlaying = false; }
    if (!postMediaIsTransferring(session) && !isPictureInPicturePlayer(session.value)) {
      try { (session.value as { pause?: () => void } | null)?.pause?.(); } catch {}
    }
    scheduleRelease(key, session);
  };
}

/**
 * True once for whoever takes a clip over after it was let go while playing.
 * Under a post, Home is frozen and holds nothing, so on Back the clip has no
 * screen for a moment and is paused. The card that then takes it carries on.
 */
export function takeReleasedPlaying<T>(session: PostMediaSession<T>): boolean {
  const playing = !!session.releasedPlaying && !session.userPaused;
  session.releasedPlaying = false;
  return playing;
}

export function ownsPostMedia<T>(session: PostMediaSession<T>, token: object): boolean {
  return (session.priorityOwner ?? session.claims[session.claims.length - 1]) === token;
}

export function preparePostMediaNavigation(url: string | null | undefined, options?: { replayEndingVideo?: boolean }): void {
  if (!url) return;
  for (const kind of ['video', 'audio']) {
    const session = sessions.get(`${kind}:${url}`);
    if (!session) continue;
    session.transferUntil = Date.now() + GRACE_MS;
    if (kind === 'video' && options?.replayEndingVideo && session.value) {
      const player: VideoPlayer = session.value;
      try {
        // A feed preview can end during navigation. Opening it explicitly
        // should play that clip before the viewer advances to its neighbour.
        const { duration, currentTime } = player;
        if (Number.isFinite(duration) && duration > 0 && currentTime > 0 &&
          duration - currentTime <= Math.min(GRACE_MS / 1000, duration / 4)) player.currentTime = 0;
      } catch { /* a released preview will be recreated by the viewer */ }
    }
  }
}

export function postMediaIsTransferring<T>(session: PostMediaSession<T>): boolean {
  return session.transferUntil > Date.now();
}

export function hasPostVideoSession(url: string | null | undefined): boolean {
  return !!url && !!sessions.get(`video:${url}`)?.value;
}

/**
 * How many post players exist right now: `players` hold a native player,
 * `held` are on a screen, `parked` wait out their grace before release. A
 * number that keeps climbing through a long Shorts scroll is a leak.
 */
export function postMediaStats(): { players: number; held: number; parked: number } {
  let players = 0, held = 0, parked = 0;
  for (const session of sessions.values()) {
    if (!session.value) continue;
    players++;
    if (session.claims.length) held++; else parked++;
  }
  return { players, held, parked };
}
