import { useCallback, useEffect, useSyncExternalStore } from "react";
import { subscribe as watchState } from "valtio";
import { getStoryRings, type MomentPeek } from "../services/stories.service";
import { afterListsQuiet } from "./scrollActivity";
import { storiesState } from "../store/stories.store";

/**
 * Who has a Moment up, for the mark on their face in chats and on profiles
 * (same as web's hooks/use-moment-peek).
 *
 * Every face on screen asks for its own address; the asks are gathered for a
 * moment and sent as one request (up to 100 at a time). Answers are kept for a
 * minute, and dropped for the people just watched when the viewer closes, so
 * the mark turns grey at once.
 */
const FRESH_MS = 60_000;
const BATCH = 100;

type Entry = { peek: MomentPeek | null; at: number };
const cache = new Map<string, Entry>();
const wanted = new Set<string>();
const inflight = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let viewerKey: string | null = null;
let generation = 0;

function publish(address: string, peek: MomentPeek | null, at: number) {
  // Timestamps are bookkeeping. Keeping the previous snapshot lets every
  // avatar whose ring stayed the same skip its render (including null → null).
  const before = cache.get(address)?.peek ?? null;
  const changed = before?.state !== peek?.state || before?.count !== peek?.count
    || before?.cover !== peek?.cover || !!before?.closeFriends !== !!peek?.closeFriends;
  cache.set(address, { peek: changed ? peek : before, at });
  if (changed) listeners.get(address)?.forEach(listener => listener());
}

async function flush() {
  timer = null;
  const retry: string[] = [];
  const all = [...wanted].filter((a) => listeners.has(a) && !inflight.has(a));
  wanted.clear();
  for (let i = 0; i < all.length; i += BATCH) {
    const batch = all.slice(i, i + BATCH);
    const key = viewerKey;
    const requestGeneration = generation;
    batch.forEach((a) => inflight.add(a));
    try {
      const { rings = {}, peeks = {}, closeFriends = {} } = (await getStoryRings(batch, !!key)) ?? ({} as never);
      // Signed in (or out) while this was on its way: ask again as the new
      // viewer, or the mark showed for a second and then never came back.
      if (requestGeneration !== generation) {
        retry.push(...batch);
        continue;
      }
      const at = Date.now();
      for (const a of batch) {
        const base = peeks[a] ?? (rings[a] ? { state: rings[a], count: 1, cover: null } : null);
        const peek = base && closeFriends[a] ? { ...base, closeFriends: true } : base;
        publish(a, peek, at);
      }
    } catch {
      if (requestGeneration !== generation) { retry.push(...batch); continue; }
      // Try again in about 15 s rather than on every render.
      const at = Date.now() - FRESH_MS + 15_000;
      for (const a of batch) cache.set(a, { peek: cache.get(a)?.peek ?? null, at });
    } finally {
      batch.forEach((a) => inflight.delete(a));
    }
  }
  retry.forEach((a) => ask(a));
}

function ask(address: string) {
  if (!listeners.has(address) || inflight.has(address)) return;
  const entry = cache.get(address);
  if (entry && Date.now() - entry.at < FRESH_MS) return;
  wanted.add(address);
  if (timer === null) timer = setTimeout(() => {
    afterListsQuiet(() => void flush());
  }, 40);
}

/** Forget these people's marks (or everyone's) so the faces on screen ask again. */
export function refreshMomentPeeks(addresses?: string[]) {
  // Keep the mark on screen while it is asked for again, so it never blinks out.
  const stale = (a: string) => {
    const e = cache.get(a);
    if (e) cache.set(a, { peek: e.peek, at: 0 });
    ask(a);
  };
  if (addresses) addresses.forEach((a) => stale(a.toLowerCase()));
  else [...cache.keys()].forEach(stale);
}

function subscribe(key: string | null, listener: () => void) {
  if (!key) return () => {};
  const group = listeners.get(key) ?? new Set<() => void>();
  listeners.set(key, group);
  group.add(listener);
  return () => {
    group.delete(listener);
    if (!group.size) {
      listeners.delete(key);
      wanted.delete(key);
    }
  };
}

// Closing the viewer: the people in it may be watched now. A Moment of your
// own finishing its upload shows on your face.
let lastViewer = storiesState.viewer;
let lastPending = storiesState.pending;
watchState(storiesState, () => {
  const viewer = storiesState.viewer;
  const pending = storiesState.pending;
  if (lastViewer && !viewer) refreshMomentPeeks(lastViewer.entries.map((e) => e.author.address));
  if (lastPending && !pending) refreshMomentPeeks();
  lastViewer = viewer;
  lastPending = pending;
});

// Marks older than a minute are asked for again while their faces are on screen.
// The old mark stays up until the answer lands (it used to vanish for a beat).
setInterval(() => {
  listeners.forEach((_group, address) => ask(address));
}, FRESH_MS);

/**
 * The Moment mark for this person's face, or null when they have none up.
 * `viewer` is the signed-in wallet (lowercase) or null.
 */
export function useMomentPeek(address: string | null | undefined, viewer: string | null): MomentPeek | null {
  if (viewer !== viewerKey) {
    viewerKey = viewer;
    generation++;
    cache.clear();
  }
  const key = address?.toLowerCase().startsWith("0x") ? address.toLowerCase() : null;
  const watch = useCallback((listener: () => void) => subscribe(key, listener), [key]);
  const snapshot = () => key ? cache.get(key)?.peek ?? null : null;
  const peek = useSyncExternalStore(watch, snapshot, snapshot);
  useEffect(() => {
    if (key) ask(key);
  }, [key, viewer]);
  return peek;
}
