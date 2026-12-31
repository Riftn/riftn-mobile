import { useCallback, useEffect, useSyncExternalStore } from 'react';

type Tally = { count: number; pending: number };
const counts = new Map<string, Tally>();
const listeners = new Map<string, Set<() => void>>();
const notify = (key: string) => listeners.get(key)?.forEach(listener => listener());

export function readCommentCount(tokenId: string, server = 0): number {
  return counts.get(String(tokenId))?.count ?? server;
}

export function updateCommentCount(tokenId: string, delta: number): void {
  const key = String(tokenId);
  const previous = counts.get(key) ?? { count: 0, pending: 0 };
  counts.set(key, {
    count: Math.max(0, previous.count + delta),
    pending: previous.pending + delta,
  });
  notify(key);
}

export function observeCommentCount(tokenId: string, server: number): void {
  const key = String(tokenId);
  const previous = counts.get(key);
  const count = !previous ? server : previous.pending < 0
    ? Math.min(previous.count, server) : Math.max(previous.count, server);
  const pending = count === server ? 0 : previous?.pending ?? 0;
  if (previous?.count === count && previous.pending === pending) return;
  counts.set(key, { count, pending });
  notify(key);
}

function subscribe(key: string, listener: () => void): () => void {
  const group = listeners.get(key) ?? new Set<() => void>();
  group.add(listener);
  listeners.set(key, group);
  return () => {
    group.delete(listener);
    if (!group.size) listeners.delete(key);
  };
}

/** Shared across feed copies and remounts; a stale card cannot undo a reply.
 *  Without `server` it only reads what the post's own card has counted. */
export function useCommentCount(tokenId: string | number | undefined, server?: number): number {
  const key = tokenId == null ? '' : String(tokenId);
  const snapshot = useCallback(() => readCommentCount(key, server ?? 0), [key, server]);
  const watch = useCallback((listener: () => void) => subscribe(key, listener), [key]);
  const count = useSyncExternalStore(watch, snapshot, snapshot);
  useEffect(() => {
    if (key && server != null) observeCommentCount(key, server);
  }, [key, server]);
  return key ? count : server ?? 0;
}
