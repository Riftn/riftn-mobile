import { useTranslation as _useCopy } from 'react-i18next';
import { useState, useCallback, useEffect, useRef } from "react";
import { runWhenSettled } from "../libs/run-when-settled";
import {
  createPoll,
  getPolls,
  POLL_BATCH_LIMIT,
  voteOnPoll,
  removePollVote,
  closePoll,
  type CreatePollParams,
} from "../services/polls.service";
import type { DmPoll } from "../services/dm/dm.types";
import { toastError, toastSuccess } from "../libs/toast";
import { storage } from "../libs/storage";
import { useUser } from "../context/AuthContext";
import { getAuthToken, isTokenForCachedUser } from "../libs/auth.utils";
import { tokenRefreshManager } from "../libs/token-refresh";

// Feed cards mount and unmount constantly while scrolling, and every card asks
// whether its post has a poll — the feed payload does not say. That used to be
// one GET /poll/<id> per card. A page is 10-20 cards against a global throttle
// of 20 requests per 10 seconds, so scrolling spent the entire budget on posts
// that turned out to have no poll, and the requests the reader actually cared
// about — the feed refresh, a comment thread — were rejected with 429 behind
// them. Measured on a real device: 33 consecutive 429s in 11 seconds, all polls.
//
// So: every card that mounts in the same tick is asked about together, in one
// GET /polls?tokenIds=..., and the answers are cached.
//
// "This post has no poll" is kept across launches, so after the first pass over
// a feed a returning reader asks about nothing at all. The owner can still add
// a poll to an existing post from its options menu; that clears the entry and
// tells any card showing the post to look again (see pollCreated). Only real
// polls, which gain votes over time, are re-fetched on a TTL.
const POLL_CACHE_TTL = 5 * 60 * 1000;

// One frame is enough to collect a screenful. Long enough that a page of cards
// mounting together lands in one request, short enough that nobody watches a
// poll appear late.
const BATCH_WINDOW_MS = 50;

// After a failed batch, wait before sending another. A failure is usually the
// rate limiter, and retrying into it immediately is what made a bad moment last.
const FAILURE_BACKOFF_MS = 10_000;

const NO_POLL_KEY = "dehub-anonymous-posts-without-polls-v2";
// The negative set only grows, so it is capped and trimmed oldest-first. 4000
// ids is far more than anyone scrolls in a session and costs a few tens of KB.
const NO_POLL_LIMIT = 4000;

const pollCache = new Map<string, Map<number, { data: DmPoll | null; ts: number }>>();

/** Ids known to have no poll, restored from disk on first use. */
let noPollIds: number[] | null = null;
let noPollSet: Set<number> | null = null;

function knownEmpty(): Set<number> {
  if (noPollSet) return noPollSet;
  try {
    const raw = storage.getString(NO_POLL_KEY);
    noPollIds = raw ? (JSON.parse(raw) as number[]) : [];
    if (!Array.isArray(noPollIds)) noPollIds = [];
  } catch {
    noPollIds = [];
  }
  noPollSet = new Set(noPollIds);
  return noPollSet;
}

function rememberEmpty(ids: number[]) {
  const set = knownEmpty();
  const added = ids.filter((id) => !set.has(id));
  if (added.length === 0) return;
  for (const id of added) set.add(id);
  noPollIds = [...(noPollIds ?? []), ...added];
  if (noPollIds.length > NO_POLL_LIMIT) {
    noPollIds = noPollIds.slice(noPollIds.length - NO_POLL_LIMIT);
    noPollSet = new Set(noPollIds);
  }
  try {
    storage.set(NO_POLL_KEY, JSON.stringify(noPollIds));
  } catch {
    // A full or unwritable store only costs us the cross-launch shortcut.
  }
}

function forgetEmpty(tokenId: number) {
  const set = knownEmpty();
  if (!set.has(tokenId)) return;
  set.delete(tokenId);
  noPollIds = (noPollIds ?? []).filter((id) => id !== tokenId);
  try {
    storage.set(NO_POLL_KEY, JSON.stringify(noPollIds));
  } catch {
    // See above.
  }
}

function isCacheFresh(cached: { data: DmPoll | null; ts: number }): boolean {
  return cached.data === null || Date.now() - cached.ts < POLL_CACHE_TTL;
}

// Ids waiting for the next flush, and everyone waiting on each of them.
type PollWaiter = (poll: DmPoll | null) => void;
const queued = new Map<string, Map<number, PollWaiter[]>>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let backoffUntil = 0;

function cachePoll(viewer: string, tokenId: number, data: DmPoll | null) {
  let cache = pollCache.get(viewer);
  if (!cache) pollCache.set(viewer, (cache = new Map()));
  cache.set(tokenId, { data, ts: Date.now() });
}

async function flush() {
  flushTimer = null;
  const next = queued.entries().next();
  if (next.done) return;
  const [viewer, pending] = next.value;
  const batch = [...pending.keys()].slice(0, POLL_BATCH_LIMIT).map((id) => {
    const waiters = pending.get(id)!;
    pending.delete(id);
    return { id, waiters };
  });
  if (!pending.size) queued.delete(viewer);

  try {
    if (viewer) await tokenRefreshManager.ensureFreshToken();
    const token = viewer ? await getAuthToken() : null;
    // Pin the request to the wallet that scheduled it. During an account
    // switch a queued card can outlive the session that created it.
    if (viewer && (!token || !isTokenForCachedUser({ address: viewer }, token))) {
      for (const { waiters } of batch) waiters.forEach((resolve) => resolve(null));
    } else {
      const res = await getPolls(batch.map(({ id }) => id), token);
      if (!res.status) throw new Error("Poll lookup failed");
      const emptyPublicIds: number[] = [];
      for (const { id, waiters } of batch) {
        const poll = res.result?.[String(id)] ?? null;
        // A private chat poll can be absent for this viewer and visible for
        // another. Only an anonymous miss on a public feed lookup is shared.
        cachePoll(viewer, id, poll);
        if (!poll && !viewer && id > 0) emptyPublicIds.push(id);
        waiters.forEach((resolve) => resolve(poll));
      }
      rememberEmpty(emptyPublicIds);
    }
  } catch {
    // Transient — a 429, a dropped socket, a timeout. Resolve so no card hangs
    // on a spinner, but do NOT cache: writing `null` here would record "this
    // post has no poll" forever on the strength of a rate limit, and the poll
    // would stay invisible for the rest of the session.
    backoffUntil = Date.now() + FAILURE_BACKOFF_MS;
    for (const { waiters } of batch) waiters.forEach((resolve) => resolve(null));
  }

  // Anything that arrived while the request was in flight, or was cut by the
  // batch cap, goes in the next one.
  if (queued.size > 0) scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer) return;
  const wait = Math.max(BATCH_WINDOW_MS, backoffUntil - Date.now());
  flushTimer = setTimeout(flush, wait);
}

function fetchPollCached(tokenId: number, viewer: string, force = false): Promise<DmPoll | null> {
  if (!force) {
    if (!viewer && knownEmpty().has(tokenId)) return Promise.resolve(null);
    const cached = pollCache.get(viewer)?.get(tokenId);
    if (cached && isCacheFresh(cached)) {
      return Promise.resolve(cached.data);
    }
  } else {
    forgetEmpty(tokenId);
  }
  return new Promise<DmPoll | null>((resolve) => {
    let pending = queued.get(viewer);
    if (!pending) queued.set(viewer, (pending = new Map()));
    const waiters = pending.get(tokenId);
    if (waiters) {
      waiters.push(resolve);
    } else {
      pending.set(tokenId, [resolve]);
    }
    scheduleFlush();
  });
}

export function invalidatePoll(tokenId: number) {
  for (const cache of pollCache.values()) cache.delete(tokenId);
  forgetEmpty(tokenId);
}

// Cards showing a post that just got a poll, waiting to refetch it.
const createdListeners = new Map<number, Set<() => void>>();

/** A poll was just added to this post: drop what we knew and refetch it on screen. */
function pollCreated(tokenId: number) {
  invalidatePoll(tokenId);
  createdListeners.get(tokenId)?.forEach((fn) => fn());
}

export function usePoll(tokenId: number | null) {
  const user = useUser();
  const viewer = (user?.walletAddress || user?.address || "").toLowerCase();
  // Seeded from the cache: a card that mounts on an answer we already hold
  // starts with it, and the effect below has nothing left to set.
  const [response, setResponse] = useState<{ tokenId: number; viewer: string; data: DmPoll | null } | undefined>(() => {
    if (tokenId == null) return undefined;
    const hit = pollCache.get(viewer)?.get(tokenId);
    return hit && isCacheFresh(hit) ? { tokenId, viewer, data: hit.data } : undefined;
  });
  const current = response?.tokenId === tokenId && response.viewer === viewer;
  const cached = tokenId == null ? undefined : pollCache.get(viewer)?.get(tokenId);
  const poll = current ? response.data : cached && isCacheFresh(cached) ? cached.data : null;
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (tokenId == null) {
      setLoading(false);
      return;
    }
    const cached = pollCache.get(viewer)?.get(tokenId);
    if (cached && isCacheFresh(cached)) {
      // Same answer as already held: keep the object, so a card mounting on a
      // cached poll (most of a feed on the way back up) does not render twice.
      setResponse((prev) => (
        prev && prev.tokenId === tokenId && prev.viewer === viewer && prev.data === cached.data
          ? prev
          : { tokenId, viewer, data: cached.data }
      ));
      setLoading(false);
      return;
    }
    setLoading(true);
    // Every feed card asks. Waiting for the scroll to settle keeps the batch
    // fetch and its state updates off a fling; cached answers above were sync.
    let cancelled = false;
    const cancel = runWhenSettled(() => {
      fetchPollCached(tokenId, viewer).then((data) => {
        if (cancelled || !mountedRef.current) return;
        setResponse({ tokenId, viewer, data });
        setLoading(false);
      });
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [tokenId, viewer]);

  const active = useRef({ tokenId, viewer });
  active.current = { tokenId, viewer };
  const refetch = useCallback(async () => {
    if (tokenId == null) return;
    const data = await fetchPollCached(tokenId, viewer, true);
    if (mountedRef.current && active.current.tokenId === tokenId && active.current.viewer === viewer) {
      setResponse({ tokenId, viewer, data });
    }
  }, [tokenId, viewer]);

  useEffect(() => {
    if (tokenId == null) return;
    const fn = () => { void refetch(); };
    let set = createdListeners.get(tokenId);
    if (!set) createdListeners.set(tokenId, (set = new Set()));
    set.add(fn);
    return () => {
      set!.delete(fn);
      if (set!.size === 0) createdListeners.delete(tokenId);
    };
  }, [tokenId, refetch]);

  return { poll, loading, refetch };
}

export function useCreatePoll() {
  const { t: _copy } = _useCopy();
  const [loading, setLoading] = useState(false);

  const create = useCallback(async (params: CreatePollParams) => {
    setLoading(true);
    try {
      const res = await createPoll(params);
      if (params.tokenId && params.tokenId > 0) pollCreated(params.tokenId);
      toastSuccess(_copy("copy.05ea13855698", { defaultValue: "Poll created" }));
      // A chat poll also comes back as the message it was sent as.
      return res.message ? { ...res.result, message: res.message } : res.result;
    } catch (e: any) {
      toastError(e?.message || _copy("copy.c653104b4b35", { defaultValue: "Failed to create poll" }));
      throw e;
    } finally {
      setLoading(false);
    }
  }, [_copy]);

  return { createPoll: create, loading };
}

export function useVoteOnPoll() {
  const { t: _copy } = _useCopy();
  const [loading, setLoading] = useState(false);

  const vote = useCallback(
    async (tokenId: number, optionIndexes: number[]) => {
      setLoading(true);
      try {
        const res = await voteOnPoll(tokenId, optionIndexes);
        invalidatePoll(tokenId);
        toastSuccess(_copy("copy.78c1c6f9aef3", { defaultValue: "Vote recorded" }));
        return res.result;
      } catch (e: any) {
        if (e?.code === "POLL_DEVICE_USED") toastError(_copy("liveOverlay.poll.deviceUsed"));
        else if (e?.code === "POLL_DEVICE_REQUIRED") toastError(_copy("liveOverlay.poll.deviceRequired"));
        else toastError(e?.message || _copy("copy.b1ae867aaa75", { defaultValue: "Failed to vote" }));
        throw e;
      } finally {
        setLoading(false);
      }
    },
    [_copy],
  );

  return { vote, loading };
}

export function useRemovePollVote() {
  const { t: _copy } = _useCopy();
  const [loading, setLoading] = useState(false);

  const remove = useCallback(async (tokenId: number) => {
    setLoading(true);
    try {
      await removePollVote(tokenId);
      invalidatePoll(tokenId);
      toastSuccess(_copy("copy.fc26f8c718dd", { defaultValue: "Vote removed" }));
    } catch (e: any) {
      toastError(e?.message || _copy("copy.d088f437ef49", { defaultValue: "Failed to remove vote" }));
      throw e;
    } finally {
      setLoading(false);
    }
  }, [_copy]);

  return { removeVote: remove, loading };
}

export function useClosePoll() {
  const { t: _copy } = _useCopy();
  const [loading, setLoading] = useState(false);

  const close = useCallback(async (tokenId: number) => {
    setLoading(true);
    try {
      await closePoll(tokenId);
      invalidatePoll(tokenId);
      toastSuccess(_copy("copy.6611b6805965", { defaultValue: "Poll closed" }));
    } catch (e: any) {
      toastError(e?.message || _copy("copy.bc3baadc3fc7", { defaultValue: "Failed to close poll" }));
      throw e;
    } finally {
      setLoading(false);
    }
  }, [_copy]);

  return { closePoll: close, loading };
}
