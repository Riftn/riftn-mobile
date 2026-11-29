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
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function loadStarredChannels(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!loading) {
    loading = AsyncStorage.getItem(KEY)
      .then((raw) => {
        const parsed = raw ? JSON.parse(raw) : [];
        // A star tapped before the read finished is kept in front.
        const stored = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
        ids = [...ids, ...stored.filter((id) => !ids.includes(id))].slice(0, MAX_STARRED);
      })
      .catch(() => {})
      .finally(() => {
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
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(ids)).catch(() => {});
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
