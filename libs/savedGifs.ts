/**
 * Saved GIFs: "Save GIF" on a message or comment, and the Saved tab in the GIF
 * picker. Newest first.
 *
 * Saved in the account's preference blob under `savedGifs`, the same key and
 * shape as riftn-web lib/saved-gifs: an array of GIF addresses. The device copy
 * is kept per account, because a GIF can come from a private message.
 */
import { useCallback, useSyncExternalStore } from "react";
import { storage } from "./storage";
import { saveAccountPrefs } from "./feed-interests";

export const SAVED_GIFS_PREF_KEY = "savedGifs";
export const SAVED_GIFS_MAX = 200;
const EMPTY: readonly string[] = Object.freeze([]);
const storageKey = (wallet: string) => `dehub.savedGifs.${wallet.toLowerCase()}`;

export function sanitiseSavedGifs(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return EMPTY;
  const urls = value.filter((url): url is string => typeof url === "string" && url.length <= 500 && /^https:\/\/\S+$/i.test(url));
  const out = [...new Set(urls)].slice(0, SAVED_GIFS_MAX);
  return out.length ? out : EMPTY;
}

const lists = new Map<string, readonly string[]>();
const listeners = new Set<() => void>();

export function getSavedGifs(wallet?: string | null): readonly string[] {
  if (!wallet) return EMPTY;
  const key = storageKey(wallet);
  const known = lists.get(key);
  if (known) return known;
  let list = EMPTY;
  try {
    const raw = storage.getString(key);
    if (raw) list = sanitiseSavedGifs(JSON.parse(raw));
  } catch { return EMPTY; } // A failed read must not cache an empty account.
  lists.set(key, list);
  return list;
}

/** Device copy only; `saveSavedGifs` also pushes to the account. */
export function writeSavedGifs(value: unknown, wallet: string): readonly string[] {
  const key = storageKey(wallet);
  const list = sanitiseSavedGifs(value);
  lists.set(key, list);
  try {
    if (list.length) storage.set(key, JSON.stringify(list));
    else storage.delete(key);
  } catch { /* still applies until the app closes */ }
  listeners.forEach((fn) => fn());
  return list;
}

const revisions = new Map<string, number>();

export function savedGifRevision(wallet: string): number {
  return revisions.get(storageKey(wallet)) ?? 0;
}

export function saveSavedGifs(value: readonly string[], wallet: string): void {
  revisions.set(storageKey(wallet), savedGifRevision(wallet) + 1);
  const list = writeSavedGifs(value, wallet);
  saveAccountPrefs(wallet.toLowerCase(), { [SAVED_GIFS_PREF_KEY]: [...list] }).catch(() => { /* the device copy stands */ });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useSavedGifs(wallet?: string | null): readonly string[] {
  const read = useCallback(() => getSavedGifs(wallet), [wallet]);
  return useSyncExternalStore(subscribe, read, read);
}
