/**
 * "Your channels": the Live TV channels starred on this phone.
 *
 * Kept on the device (AsyncStorage), like the web keeps them in the browser.
 * Read once at start, then served from memory so the TV screen and its cards
 * re-render together when a star changes.
 */
import { useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "riftn.tv.starred";
const MAX_STARRED = 60;

let ids: string[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
// A tap before hydration overrides the stored state, including an unstar.
let pending: Set<string> | null = new Set();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function persist() {
  AsyncStorage.setItem(KEY, JSON.stringify(ids)).catch(() => {});
}

export function loadStarredChannels(): Promise<void> {
  const edits = pending;
  if (!edits) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(KEY)
      .then((raw) => {
        let parsed: unknown;
        try {
          parsed = raw ? JSON.parse(raw) : [];
        } catch {
          parsed = [];
        }
        // A star tapped before the read finished is kept in front.
        const stored = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
        pending = null;
        ids = [...ids, ...stored.filter((id) => !edits.has(id))].slice(0, MAX_STARRED);
        if (edits.size) persist();
      })
      .catch(() => { /* Keep edits in memory and retry the read on the next tap. */ })
      .finally(() => {
        loading = null;
        loaded = true;
        emit();
      });
  }
  return loading;
}

export function getStarredChannelIds(): string[] {
  return ids;
}

/** Newest star first, so the channel just starred leads "Your channels". */
export function toggleChannelStar(id: string): boolean {
  const starred = ids.includes(id);
  ids = starred ? ids.filter((x) => x !== id) : [id, ...ids].slice(0, MAX_STARRED);
  if (pending) {
    pending.add(id);
    void loadStarredChannels();
  } else {
    persist();
  }
  emit();
  return !starred;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStarredChannelIds(): { ids: string[]; loaded: boolean } {
  useEffect(() => {
    void loadStarredChannels();
  }, []);
  const current = useSyncExternalStore(subscribe, getStarredChannelIds);
  const isLoaded = useSyncExternalStore(subscribe, () => loaded);
  return { ids: current, loaded: isLoaded };
}
