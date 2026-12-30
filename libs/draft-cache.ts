/**
 * Draft Cache
 * ===========
 * One durable store for every half-typed message in the app — DMs, group
 * chats, live chat. Text survives backing out of the thread, the screen
 * unmounting under the navigator, and the app being killed.
 *
 * Mirrors web's `src/lib/draft-cache.ts`, including the store shape, so the two
 * behave identically and a fix to one is a readable fix to the other.
 *
 * Why keyed on the peer and not the conversation: a thread you have never sent
 * to has no conversation id at all until `createAndStart` answers, and it gets
 * one seconds later while the composer is open. Anything keyed on that id is
 * being written under one name and read under another.
 *
 * MMKV, not AsyncStorage: reads must be synchronous. Async hydration means the
 * composer mounts empty and the draft pops in a frame later, which is both
 * visible and racy against the first keystroke.
 *
 * @module libs/draft-cache
 */

import { AppState } from "react-native";

import { storage } from "./storage";

const STORAGE_KEY = "dehub-drafts-v1";

/** Older than this and the draft is forgotten — a month-old half-sentence is noise. */
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
/** Newest-first cap, well above how many threads anyone touches in a month. */
const MAX_ENTRIES = 300;
/** Combined character budget. Entries are evicted whole, never truncated. */
const MAX_CHARS = 1_000_000;
/**
 * Up to this many characters the whole store is rewritten on every change, so
 * a message draft is on disk the moment it is typed. Past it (an open editor
 * project is hundreds of KB) a rewrite per keystroke or per drag frame costs
 * real frames, so those writes are gathered and land shortly after.
 */
const SYNC_WRITE_CHARS = 32_000;
const GATHERED_WRITE_MS = 250;

interface DraftEntry {
  /** The text itself. */
  t: string;
  /** Last-updated ms epoch — drives expiry and the newest-first trim. */
  u: number;
}

type DraftStore = Record<string, DraftEntry>;

let store: DraftStore | null = null;
let readFailed = false;
let needsWrite = false;
const clearedWhileUnreadable = new Set<string>();

/**
 * Monotonic stamp. Several drafts can be written inside one millisecond, and
 * with a plain Date.now() the trim would settle ties by insertion order — i.e.
 * keep the OLDEST and evict what was just typed.
 */
let lastStamp = 0;
function stamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    try { listener(); } catch { /* a bad subscriber must not break typing */ }
  }
}

/** Subscribe to draft changes — the conversation list uses this for its "Draft" line. */
export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function load(): DraftStore {
  if (store) return store;
  store = {};
  try {
    readFailed = true;
    const raw = storage.getString(STORAGE_KEY);
    readFailed = false;
    if (!raw) return store;
    const parsed = JSON.parse(raw) as { v?: number; d?: unknown };
    if (!parsed || parsed.v !== 1 || typeof parsed.d !== "object" || parsed.d === null) {
      return store;
    }
    const cutoff = Date.now() - MAX_AGE;
    for (const [key, value] of Object.entries(parsed.d as Record<string, unknown>)) {
      const entry = value as Partial<DraftEntry>;
      if (typeof entry?.t !== "string" || typeof entry?.u !== "number") continue;
      if (entry.u < cutoff) continue;
      store[key] = { t: entry.t, u: entry.u };
      lastStamp = Math.max(lastStamp, entry.u);
    }
  } catch {
    store = {};
  }
  return store;
}

let pendingWrite: ReturnType<typeof setTimeout> | null = null;
let watchingAppState = false;

function writeNow(): void {
  if (pendingWrite) {
    clearTimeout(pendingWrite);
    pendingWrite = null;
  }
  if (!store) return;
  if (readFailed) {
    // Only local edits are known. Recover the older entries before replacing disk.
    const local = store;
    store = null;
    const recovered = load();
    for (const key of clearedWhileUnreadable) delete recovered[key];
    for (const [key, entry] of Object.entries(local).sort((a, b) => a[1].u - b[1].u)) {
      recovered[key] = { t: entry.t, u: stamp() };
    }
    store = recovered;
    if (readFailed) return;
    clearedWhileUnreadable.clear();
    trimStore();
  }
  try {
    let empty = true;
    for (const key in store) {
      if (Object.prototype.hasOwnProperty.call(store, key)) { empty = false; break; }
    }
    if (empty) {
      storage.delete(STORAGE_KEY);
      needsWrite = false;
      return;
    }
    storage.set(STORAGE_KEY, JSON.stringify({ v: 1, w: Date.now(), d: store }));
    needsWrite = false;
  } catch {
    // MMKV is synchronous and local; a failure here is not worth breaking a
    // keystroke over. The in-memory mirror still holds the draft.
  }
}

function trimStore(): number {
  if (!store) return 0;
  let chars = 0;
  try {
    const snapshot = store;
    const kept: DraftStore = {};
    // Counted here: this runs on every keystroke, and listing the keys again
    // on each pass made it quadratic in the number of drafts.
    let count = 0;
    for (const key of Object.keys(snapshot).sort((a, b) => snapshot[b].u - snapshot[a].u)) {
      if (count >= MAX_ENTRIES) break;
      if (chars && chars + snapshot[key].t.length > MAX_CHARS) continue;
      kept[key] = snapshot[key];
      chars += snapshot[key].t.length;
      count += 1;
    }
    store = kept;
  } catch {
    // Nothing trimmed; write what is held.
  }
  return chars;
}

function persist(): void {
  needsWrite = true;
  if (trimStore() <= SYNC_WRITE_CHARS) {
    writeNow();
    return;
  }
  if (pendingWrite) return;
  pendingWrite = setTimeout(writeNow, GATHERED_WRITE_MS);
  if (!watchingAppState) {
    watchingAppState = true;
    // Leaving the app is the last moment a gathered write can still land.
    AppState.addEventListener("change", (state) => {
      if (state !== "active") flushDrafts();
    });
  }
}

/** Read the saved draft for a scope. Returns '' when there is none. */
export function readDraft(key: string): string {
  if (!key) return "";
  return load()[key]?.t ?? "";
}

/** True when a scope currently holds a draft. */
export function hasDraft(key: string): boolean {
  return !!key && !!load()[key];
}

/**
 * Save (or, for empty text, delete) the draft for a scope.
 * Only an empty string clears; whitespace and line endings are preserved exactly.
 */
export function writeDraft(key: string, text: string): void {
  if (!key) return;
  const current = load();
  if (!text.length) {
    if (!(key in current)) return;
    if (readFailed) clearedWhileUnreadable.add(key);
    delete current[key];
  } else {
    if (current[key]?.t === text) return;
    current[key] = { t: text, u: stamp() };
  }
  emit();
  persist();
}

/** Drop a draft — call once the message has actually gone out. */
export function clearDraft(key: string): void {
  if (!key) return;
  const current = load();
  if (!(key in current) && !readFailed) return;
  if (readFailed) clearedWhileUnreadable.add(key);
  delete current[key];
  emit();
  persist();
}

/**
 * The scope a 1:1 or group thread's draft lives under. Stable for its whole life.
 *
 * Scoped to the VIEWER as well as the thread. The drafts live in one shared
 * blob that neither sign-out nor a profile switch clears — both wipe the
 * engagement cache, link counters, unlock records and the query cache, and
 * neither touches this — so a key naming only the other person meant the next
 * account to open that conversation was handed the previous account's
 * half-typed message.
 *
 * A missing viewer yields null rather than an unscoped key: no key means the
 * composer simply does not persist, which is the safe direction. An unscoped
 * key is the bug.
 */
export function dmDraftKey(
  viewerAddress?: string | null,
  peerAddress?: string | null,
  groupId?: string | null,
): string | null {
  if (!viewerAddress) return null;
  const me = viewerAddress.toLowerCase();
  if (groupId) return `${me}|group:${groupId}`;
  if (peerAddress) return `${me}|dm:${peerAddress.toLowerCase()}`;
  return null;
}

/** Test seam — drops the in-memory mirror so the next read re-parses storage. */
export function __resetDraftCacheForTests(): void {
  if (pendingWrite) clearTimeout(pendingWrite);
  pendingWrite = null;
  store = null;
  readFailed = false;
  needsWrite = false;
  clearedWhileUnreadable.clear();
  lastStamp = 0;
  listeners.clear();
}

/** Lands a gathered write now: on unmount, on leaving the app, after a clear. */
export function flushDrafts(): void {
  if (pendingWrite || needsWrite) writeNow();
}
