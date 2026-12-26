/**
 * Feed View: how Home draws its posts (same choice and key as web
 * lib/feed-view-mode).
 *
 * - `posts`: full posts one under the other (the look the feed always had).
 * - `list` (shown as "Wide"): a big thumbnail with the title, the channel, views and age under it.
 * - `grid`: small tiles three across, like a profile grid.
 *
 * One choice per tab ("home" and "videos"; the app has Home only, web has
 * both), kept on the device for the first paint and in the account's
 * preferences blob as `feedViewMode`, so it follows the reader to web and
 * back. useNavOrderServerSync pulls it on sign-in.
 */
import { useSyncExternalStore } from "react";
import { storage } from "./storage";

export type FeedViewMode = "posts" | "list" | "grid";
export type FeedViewTab = "home" | "videos";
export type FeedViewModes = Record<FeedViewTab, FeedViewMode>;

export const FEED_VIEW_PREF_KEY = "feedViewMode";
export const DEFAULT_FEED_VIEW_MODES: FeedViewModes = { home: "posts", videos: "posts" };

const STORAGE_KEY = "feed-view-mode";
const listeners = new Set<() => void>();

function normaliseMode(value: unknown): FeedViewMode {
  return value === "list" || value === "grid" ? value : "posts";
}

export function normaliseFeedViewModes(value: unknown): FeedViewModes {
  const raw = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return { home: normaliseMode(raw.home), videos: normaliseMode(raw.videos) };
}

let cached: FeedViewModes | null = null;

export function getFeedViewModes(): FeedViewModes {
  if (cached) return cached;
  try {
    const raw = storage.getString(STORAGE_KEY);
    cached = normaliseFeedViewModes(raw ? JSON.parse(raw) : null);
  } catch {
    cached = DEFAULT_FEED_VIEW_MODES;
  }
  return cached;
}

export function writeFeedViewModes(modes: FeedViewModes): void {
  const next = normaliseFeedViewModes(modes);
  const now = getFeedViewModes();
  if (now.home === next.home && now.videos === next.videos) return;
  cached = next;
  try {
    storage.set(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* keep the pick for this session */
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useFeedViewMode(tab: FeedViewTab): FeedViewMode {
  return useSyncExternalStore(subscribe, () => getFeedViewModes()[tab], () => "posts");
}

/**
 * Sets the feed's view here and on the account. One pick covers every tab
 * (web applies it to all its feed tabs), so both keys always carry it.
 */
export async function setFeedViewMode(_tab: FeedViewTab, mode: FeedViewMode, wallet?: string | null): Promise<void> {
  const next: FeedViewModes = { home: mode, videos: mode };
  writeFeedViewModes(next);
  if (!wallet) return;
  try {
    const { saveAccountPrefs } = await import("./feed-interests");
    await saveAccountPrefs(wallet, { [FEED_VIEW_PREF_KEY]: next });
  } catch {
    /* the device copy stands; the next pick tries again */
  }
}
