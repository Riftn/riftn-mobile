/**
 * One shared recheck loop per ended stream while its replay is processing.
 *
 * Every card showing the same post (feed, post page, a recycled row) joins
 * the same loop, so a post never has more than one request in flight. The
 * loop pauses while the page is hidden, checks at once when it comes back or
 * the network reconnects, backs off between checks, and stops for good on a
 * terminal recording state, when the wait window closes, or when the last
 * watcher leaves. A response that arrives after its loop was torn down or
 * superseded is dropped.
 */
import { isReplaySettled, replayInfo, replayRecheckDelay, REPLAY_WAIT_MS } from './live-replay';

export type ReplayListener = (stream: unknown, info: { expired?: boolean }) => void;

export interface ReplayWatchEnv {
  /** Reads the freshest stream record for a post (authorized as the viewer). */
  fetchStream: (tokenId: string) => Promise<unknown>;
  isForeground: () => boolean;
  /** Calls back on resume / reconnect; returns an unsubscribe. */
  onResume: (callback: () => void) => () => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

interface Entry {
  listeners: Set<ReplayListener>;
  attempt: number;
  timer?: unknown;
  generation: number;
  inflight: boolean;
  deadline: number;
  lastCheck: number;
}

/** Shortest gap between two checks of one post, whatever asks for them. */
const MIN_GAP_MS = 2_000;

export function createReplayWatcher(env: ReplayWatchEnv) {
  const now = env.now ?? Date.now;
  const setTimer = env.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = env.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const entries = new Map<string, Entry>();
  /** Settled records, so a recycled card shows the replay at once. */
  const settled = new Map<string, unknown>();
  let offResume: (() => void) | undefined;

  const stop = (tokenId: string) => {
    const entry = entries.get(tokenId);
    if (!entry) return;
    if (entry.timer !== undefined) clearTimer(entry.timer);
    entry.generation += 1;
    entries.delete(tokenId);
    if (!entries.size && offResume) { offResume(); offResume = undefined; }
  };

  const schedule = (tokenId: string, entry: Entry) => {
    if (entry.timer !== undefined) clearTimer(entry.timer);
    entry.timer = setTimer(() => { entry.timer = undefined; void check(tokenId); }, replayRecheckDelay(entry.attempt));
  };

  const finish = (tokenId: string, entry: Entry, stream: unknown, expired: boolean) => {
    const listeners = [...entry.listeners];
    stop(tokenId);
    listeners.forEach(listener => listener(stream, { expired }));
  };

  async function check(tokenId: string) {
    const entry = entries.get(tokenId);
    if (!entry || entry.inflight) return;
    if (now() > entry.deadline) { finish(tokenId, entry, undefined, true); return; }
    // Hidden: wait for the resume callback instead of spending requests.
    if (!env.isForeground()) return;
    entry.inflight = true;
    entry.lastCheck = now();
    const generation = entry.generation;
    let stream: unknown;
    let ok = false;
    try {
      stream = await env.fetchStream(tokenId);
      ok = true;
    } catch {
      // Transient: says nothing about whether a replay exists.
    }
    if (entries.get(tokenId) !== entry || entry.generation !== generation) return;
    entry.inflight = false;
    if (ok) {
      const info = replayInfo(stream, { now: now() });
      if (info.phase !== 'expired' && isReplaySettled(info.phase)) {
        settled.set(tokenId, stream);
        finish(tokenId, entry, stream, false);
        return;
      }
      entry.listeners.forEach(listener => listener(stream, {}));
    }
    entry.attempt += 1;
    if (now() > entry.deadline) { finish(tokenId, entry, undefined, true); return; }
    schedule(tokenId, entry);
  }

  const resumeAll = () => {
    for (const [tokenId, entry] of entries) {
      if (entry.inflight || now() - entry.lastCheck < MIN_GAP_MS) continue;
      if (entry.timer !== undefined) { clearTimer(entry.timer); entry.timer = undefined; }
      void check(tokenId);
    }
  };

  return {
    /**
     * Join (or start) the loop for `tokenId`. `endedAtMs` bounds the wait.
     * Returns the unsubscribe; the loop ends when its last watcher leaves.
     */
    watch(tokenId: string, listener: ReplayListener, endedAtMs = now()): () => void {
      const deadline = endedAtMs + REPLAY_WAIT_MS;
      let entry = entries.get(tokenId);
      if (!entry) {
        entry = { listeners: new Set(), attempt: 0, generation: 0, inflight: false, deadline, lastCheck: 0 };
        entries.set(tokenId, entry);
        offResume ??= env.onResume(resumeAll);
        schedule(tokenId, entry);
      } else {
        entry.deadline = Math.max(entry.deadline, deadline);
      }
      entry.listeners.add(listener);
      const own = entry;
      return () => {
        own.listeners.delete(listener);
        if (!own.listeners.size && entries.get(tokenId) === own) stop(tokenId);
      };
    },
    /** A record that already settled this session. */
    settled(tokenId: string): unknown { return settled.get(tokenId); },
    /** Test seam. */
    activeCount(): number { return entries.size; },
    reset() { [...entries.keys()].forEach(stop); settled.clear(); },
  };
}

export type ReplayWatcher = ReturnType<typeof createReplayWatcher>;
