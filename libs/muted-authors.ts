/**
 * Accounts the viewer muted since the app opened, so their posts leave the
 * feeds at once instead of after the next refresh.
 *
 * A mute is quieter than a block: it only touches feeds. The author's own
 * profile, comments and messages never read this list. The server already
 * leaves muted accounts out of every new feed page, so only the rows already
 * loaded need this. An unmute asks for the feeds again.
 *
 * In-memory and per account, like libs/blocked-authors: cleared on sign-out.
 */
import { useSyncExternalStore } from "react";
import { queryClient } from "../config/queryClient";
import { pruneAuthorFromQueryCache } from "./blocked-authors";

const muted = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

/** The feeds a mute empties. A profile's own list is not one of them. */
const MUTED_FEEDS = new Set<unknown>(["home-feed", "home-images", "home-shorts"]);
const inFeeds = (queryKey: readonly unknown[]): boolean => MUTED_FEEDS.has(queryKey[0]);

const keyOf = (address?: string | null): string => (address || "").trim().toLowerCase();

function emit(): void {
  version += 1;
  listeners.forEach((fn) => fn());
}

export function subscribeMutedAuthors(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isAuthorMuted(address?: string | null): boolean {
  const key = keyOf(address);
  return !!key && muted.has(key);
}

/** The author of a feed row, read the way the cards read it. */
export function isPostAuthorMuted(row: unknown): boolean {
  if (!muted.size || !row || typeof row !== "object") return false;
  const r = row as Record<string, any>;
  return isAuthorMuted(r.minterUser?.address || r.minter || r.owner);
}

export function setAuthorMuted(address: string | null | undefined, isMuted: boolean): void {
  const key = keyOf(address);
  if (!key || muted.has(key) === isMuted) return;
  if (isMuted) muted.add(key);
  else muted.delete(key);
  emit();
  if (isMuted) pruneAuthorFromQueryCache(key, inFeeds);
  else void queryClient.invalidateQueries({ predicate: (query) => inFeeds(query.queryKey) });
}

export function clearMutedAuthors(): void {
  if (!muted.size) return;
  muted.clear();
  emit();
}

const getVersion = () => version;

/** Changes on every mute or unmute. A list filtering through isPostAuthorMuted puts it in its deps. */
export function useMutedAuthorsVersion(): number {
  return useSyncExternalStore(subscribeMutedAuthors, getVersion, getVersion);
}
