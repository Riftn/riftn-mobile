import { AppState } from "react-native";
import { QueryClient, dehydrate, focusManager } from "@tanstack/react-query";
import { persistQueryClientRestore } from "@tanstack/react-query-persist-client";
import { interruptScrolling, isAnyListScrolling, remainingListQuietMs, subscribeListsIdle } from "../libs/scrollActivity";
import { isOfflineNow } from "../libs/network-online";
import { noteWork } from "../libs/workNotes";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import { dropSavedQueryCache, readSavedQueryCache, savedQueryCacheExists, writeSavedQueryCache } from "../libs/queryCacheStore";

// React Native has no window focus — drive react-query's focus state from
// AppState so stale queries refetch when the app returns to the foreground.
//
// Only a real background counts. react-query pauses any request that is
// between retries while focus is off (retryer: `focusManager.isFocused() &&
// ...`), and a paused request is not a failed one — it makes no call, throws
// nothing, and leaves the query pending, so the screen sits on its skeleton
// with no error and no way back until focus returns. `inactive` is the state
// Android reports for a notification shade, a permission dialog or the recents
// preview; the app is still on screen and its requests must keep running. See
// useAppLifecycle: those transitions fire constantly.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Matches the web app (dehubweb/src/App.tsx:177-180). Was 60s, which —
      // combined with focusManager below — made every foreground after a
      // 60s background trigger a full refetch storm.
      staleTime: 5 * 60_000,
      // Deliberately NOT web's 15min: this must be >= the persister's maxAge,
      // otherwise restored entries are garbage-collected immediately on cold
      // start and the persisted feed never paints.
      gcTime: 24 * 60 * 60 * 1000,
      // Web sets false. The focusManager wiring below still pauses/resumes
      // queries with AppState, but returning to the app no longer refetches
      // everything that happens to be stale.
      refetchOnWindowFocus: false,
      // One retry, except for "too many requests": asking again a second
      // later only adds to the count that caused it. Nor without a connection:
      // the page says it couldn't load, and asks again once there is one (App).
      retry: (failureCount, error) =>
        (error as { status?: number } | null)?.status !== 429 && failureCount < 1 && !isOfflineNow(),
    },
  },
});

// Infinite feed query roots (see InfiniteVideoFeed / HomeImageGrid /
// ShortsGrid, and Feed/InfiniteFeed for profile and community feeds). Each
// accumulates every scrolled page under the 24h gcTime, so persisting them
// whole means JSON.stringify(<entire cache>) runs on the JS thread on each
// throttle tick while the user scrolls — the periodic scroll-stutter
// signature. We keep only the first page before writing: enough to paint the
// feed instantly on cold start, but a small, fixed-size payload to serialise.
//
// Any query whose data carries a `pages` array is an infinite query and gets
// the same treatment. A fixed key list used to miss the music feed and the
// feature-requests board, which were persisted whole on every throttle tick.
type InfiniteData = { pages?: unknown[]; pageParams?: unknown[] };

// JSON writes a Map or Set as {}, so an entry holding one comes back from
// disk as a plain object and crashes the screen that iterates it (the
// Requests comment thread keeps its rows in a Map). Such entries are not saved.
function holdsMapOrSet(data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  if (data instanceof Map || data instanceof Set) return true;
  return Object.values(data as Record<string, unknown>).some((value) => value instanceof Map || value instanceof Set);
}

/** The first page of a paged entry, the same object for the same data, so its text is only written once. */
const firstPages = new WeakMap<object, InfiniteData>();
function firstPageOf(data: InfiniteData): InfiniteData {
  let first = firstPages.get(data);
  if (!first) {
    first = {
      ...data,
      pages: data.pages!.slice(0, 1),
      pageParams: Array.isArray(data.pageParams) ? data.pageParams.slice(0, 1) : data.pageParams,
    };
    firstPages.set(data, first);
  }
  return first;
}

function trimPersistedClient(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.filter((q) =>
        // The Moment audience is owner-only and should stay in memory.
        q.queryKey[0] !== "moment-viewers" && !holdsMapOrSet(q.state?.data)
      ).map((q) => {
        const data = q.state?.data as InfiniteData | undefined;
        if (
          data &&
          typeof data === "object" &&
          Array.isArray(data.pages) &&
          data.pages.length > 1
        ) {
          return {
            ...q,
            state: { ...q.state, data: firstPageOf(data) },
          };
        }
        return q;
      }),
    },
  };
}

/**
 * The saved cache is read and parsed on the JS thread at every cold start,
 * while the first screen is being built. Left alone it only grows (one
 * account reached 7.6 MB and 340 entries), and the launch waits on it. Past
 * this size the newest entries are kept, the home feeds first, and the rest
 * is fetched again when it is opened.
 */
export const SAVED_CACHE_BUDGET = 1_500_000;
const FIRST_SCREEN_KEYS = new Set(["home-feed", "home-shorts"]);

/**
 * What each answer reads as on disk. Writing the whole cache out as text took
 * over a second on a slow phone, twice when it was over the budget, and nearly
 * all of it was answers that had not changed since the last save.
 */
const dataTexts = new WeakMap<object, string>();

/** An answer as text. Throws where JSON cannot write it. */
function dataText(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return JSON.stringify(data);
  let text = dataTexts.get(data);
  if (text === undefined) {
    text = JSON.stringify(data);
    dataTexts.set(data, text);
  }
  return text;
}

type SavedQuery = PersistedClient["clientState"]["queries"][number];

function queryText({ state, ...query }: SavedQuery): string {
  const { data, ...rest } = state;
  const text = dataText(data);
  const about = JSON.stringify(rest);
  const stateText = text === undefined ? about : `${about.slice(0, -1)}${about.length > 2 ? "," : ""}"data":${text}}`;
  const shell = JSON.stringify(query);
  return `${shell.slice(0, -1)}${shell.length > 2 ? "," : ""}"state":${stateText}}`;
}

let saveFailureReported = false;

function reportLeftOut(dropped: string[], error: unknown): void {
  if (saveFailureReported) return;
  saveFailureReported = true;
  const names = Array.from(new Set(dropped)).slice(0, 12).join(", ");
  const message = String((error as Error)?.message);
  // eslint-disable-next-line no-console
  console.warn(`[cache] save skipped ${dropped.length} entries: ${names || "mutations"} (${message.slice(0, 120)})`);
  try {
    require("../libs/errorReporter").reportError("QueryCache", ["Saved cache left entries out"], {
      level: "warn",
      metadata: { dropped: names, count: dropped.length, message: message.slice(0, 200) },
    });
  } catch {
    /* reporting is best effort */
  }
}

/**
 * One value JSON cannot write (a BigInt from a chain read, a circular object)
 * used to throw away the whole save, silently, every time: nothing was ever on
 * disk, and every cold start waited on the network for its first feed. Entries
 * that cannot be written are now left out and the rest is saved.
 */
export function serializePersistedClient(client: PersistedClient): string {
  const dropped: string[] = [];
  let failure: unknown;
  let mutations = "[]";
  try {
    mutations = JSON.stringify(client.clientState.mutations ?? []);
  } catch (error) {
    failure = error; // mutations are only replayed when they can be written
  }
  const entries: { index: number; text: string; first: boolean; at: number }[] = [];
  client.clientState.queries.forEach((query, index) => {
    try {
      entries.push({
        index,
        text: queryText(query),
        first: FIRST_SCREEN_KEYS.has(String(query.queryKey?.[0])),
        at: query.state?.dataUpdatedAt ?? 0,
      });
    } catch (error) {
      failure = error;
      dropped.push(String(query.queryKey?.[0]));
    }
  });
  if (failure) reportLeftOut(dropped, failure);
  // The home feeds first, then the newest, while there is room.
  entries.sort((a, b) => Number(b.first) - Number(a.first) || b.at - a.at);
  let room = SAVED_CACHE_BUDGET - mutations.length - 200;
  const kept: typeof entries = [];
  for (const entry of entries) {
    if (entry.text.length > room) continue;
    room -= entry.text.length + 1;
    kept.push(entry);
  }
  kept.sort((a, b) => a.index - b.index);
  return `{"buster":${JSON.stringify(client.buster)},"timestamp":${JSON.stringify(client.timestamp)},"clientState":{"mutations":${mutations},"queries":[${kept.map((entry) => entry.text).join(",")}]}}`;
}

let savedNoted = false;

/** Said once a session, as a warning: release builds strip console.log. */
function noteSaved(length: number, reason: string): void {
  if (savedNoted) return;
  savedNoted = true;
  const onDisk = savedQueryCacheExists();
  // eslint-disable-next-line no-console
  console.warn(`[cache] saved ${Math.round(length / 1024)}kB (${reason}), on disk: ${onDisk}`);
}
let writeFailureReported = false;

function noteCache(key: string, value: string): void {
  try {
    require("../libs/launchTiming").noteLaunch(key, value);
  } catch {
    /* a launch note only */
  }
}

function reportSaveFailure(message: string): void {
  if (writeFailureReported) return;
  writeFailureReported = true;
  // eslint-disable-next-line no-console
  console.warn(`[cache] ${message}`);
  try {
    require("../libs/errorReporter").reportError("QueryCache", ["Saved cache was not written"], {
      level: "warn",
      metadata: { message },
    });
  } catch {
    /* reporting is best effort */
  }
}

// Restore through TanStack so expiry, buster and hydration semantics stay
// intact. Subscription is separate: its default subscriber dehydrates ALL
// queries on every event before the storage throttle gets a chance to run.
export async function restoreQueryCache(): Promise<void> {
  markCachePhase("cacheRestoreStarted");
  await persistQueryClientRestore({
    queryClient,
    maxAge: PERSIST_MAX_AGE,
    buster: PERSIST_BUSTER,
    persister: {
      restoreClient: () => {
        const saved = readSavedQueryCache();
        noteCache("disk", saved ? `${Math.round(saved.length / 1024)}kB` : "empty");
        return saved ? JSON.parse(saved) as PersistedClient : undefined;
      },
      removeClient: () => {
        noteCache("diskDropped", "expired or changed");
        dropSavedQueryCache();
      },
      persistClient: () => saveQueryCacheNow("explicit"),
    },
  });
  markRestoredCacheStale();
  markCachePhase("cacheRestored");
}

function markCachePhase(phase: "cacheRestoreStarted" | "cacheRestored"): void {
  try {
    require("../libs/launchTiming").markLaunchPhase(phase);
  } catch {
    /* a launch note only */
  }
}

export const PERSIST_MAX_AGE = 24 * 60 * 60 * 1000;

// Bump to invalidate every persisted cache after a breaking shape change
// (e.g. feed item structure changes between app versions).
export const PERSIST_BUSTER = "v1";

/** How long one step of getting the save ready may hold the app up. */
const WARM_STEP_MS = 8;

/**
 * Writes the answers out as text a few at a time, so the save after it finds
 * them ready and nothing on screen waits. Returns a stop.
 */
function readyTexts(done: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queries = queryClient.getQueryCache().getAll().slice();
  let at = 0;
  const step = () => {
    const until = Date.now() + WARM_STEP_MS;
    while (at < queries.length) {
      const { status, data } = queries[at++].state;
      if (status !== "success" || !data || typeof data !== "object" || holdsMapOrSet(data)) continue;
      const pages = (data as InfiniteData).pages;
      try {
        dataText(Array.isArray(pages) && pages.length > 1 ? firstPageOf(data as InfiniteData) : data);
      } catch {
        /* the save leaves it out and says so */
      }
      if (Date.now() >= until) {
        timer = setTimeout(step, 16);
        return;
      }
    }
    done();
  };
  step();
  return () => clearTimeout(timer);
}

/** Read the current client only at flush time. Never hold a saved account's
 * snapshot in a timer after clearing the cache or switching profiles. */
export function saveQueryCacheNow(reason: string): void {
  noteWork("save cache");
  try {
    const text = serializePersistedClient(
      trimPersistedClient({ buster: PERSIST_BUSTER, timestamp: Date.now(), clientState: dehydrate(queryClient) }),
    );
    writeSavedQueryCache(text);
    noteSaved(text.length, reason);
  } catch (error) {
    reportSaveFailure(`save failed (${reason}): ${String((error as Error)?.message).slice(0, 160)}`);
  }
}

export function startQueryCachePersistence(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting = false;
  let stopped = false;
  let stopReadying: (() => void) | undefined;
  const cancel = () => {
    stopReadying?.();
    stopReadying = undefined;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    waiting = false;
  };
  const schedule = (delay: number) => {
    if (stopped || waiting || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (isAnyListScrolling()) {
        waiting = true;
        return;
      }
      // A short follow-up flick can fit entirely inside the pending timer.
      const remaining = remainingListQuietMs(400);
      if (remaining > 0) schedule(remaining);
      else {
        stopReadying?.();
        stopReadying = readyTexts(() => saveQueryCacheNow("timer"));
      }
    }, delay);
  };
  // Give the final frame and fast follow-up swipes priority over JSON and I/O.
  const offIdle = subscribeListsIdle(() => {
    if (!waiting) return;
    waiting = false;
    schedule(400);
  });
  const changed = (event: { type: string; query?: { queryKey: readonly unknown[] }; action?: { type: string } }) => {
    if (event.type === "updated" && event.action?.type === "success") noteWork(`data ${String(event.query?.queryKey[0])}`);
    if (event.type === "added" || event.type === "updated" || event.type === "removed") schedule(30_000);
  };
  const offQueries = queryClient.getQueryCache().subscribe(changed);
  const offMutations = queryClient.getMutationCache().subscribe(changed);
  const subscription = AppState.addEventListener("change", status => {
    if (status !== "inactive") focusManager.setFocused(status === "active");
    if (status === "background") {
      interruptScrolling();
      cancel();
      saveQueryCacheNow("background");
    }
  });
  schedule(10_000);
  return () => {
    stopped = true;
    cancel();
    offQueries();
    offMutations();
    offIdle();
    subscription.remove();
  };
}

/** When this JS context started. Anything fetched since is this session's own. */
const SESSION_START = Date.now();

/**
 * Stamp restored entries stale. Call once, right after the persister finishes
 * restoring, before the query observers resume.
 *
 * Restored data is last-known, never current. A hydrated entry keeps its
 * ORIGINAL `dataUpdatedAt`, and staleTime above is five minutes — so a cold
 * start inside that window leaves react-query believing the restored feed is
 * fresh and no refetch is issued at all. The feed then paints the like and view
 * counts from whenever the app was last open, and (refetchOnWindowFocus being
 * false) nothing corrects them. Same fix as dehubweb's query-persist.
 *
 * `dataUpdatedAt: 0` rather than `isInvalidated` alone, because prefetch paths
 * compare timestamps against staleTime and never read the flag.
 */
export function markRestoredCacheStale(): void {
  try {
    const restored = queryClient.getQueryCache().getAll().filter((query) => query.state.data !== undefined && query.state.dataUpdatedAt < SESSION_START);
    require("../libs/launchTiming").noteLaunch("restored", `${restored.length} entries`);
  } catch {
    /* a launch note only */
  }
  for (const query of queryClient.getQueryCache().getAll()) {
    if (query.state.status !== "success") continue;
    // Anything this session already fetched is genuinely fresh — leave it be.
    if (query.state.dataUpdatedAt >= SESSION_START) continue;
    query.setState({ ...query.state, dataUpdatedAt: 0, isInvalidated: true });
  }
}
