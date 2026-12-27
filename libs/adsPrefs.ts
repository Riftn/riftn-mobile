import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** One remembered choice, shared by everything on screen that shows it. */
function remembered<T extends string>(key: string, allowed: readonly T[]) {
  const listeners = new Set<() => void>();
  let value: T = allowed[0];
  let touched = false;
  let loaded = false;
  const tell = () => listeners.forEach((listener) => listener());
  const load = () => {
    if (loaded) return;
    loaded = true;
    AsyncStorage.getItem(key).then((saved) => {
      if (touched || !allowed.includes(saved as T)) return;
      value = saved as T;
      tell();
    }).catch(() => undefined);
  };
  const set = (next: T) => {
    touched = true;
    value = next;
    AsyncStorage.setItem(key, next).catch(() => undefined);
    tell();
  };
  const subscribe = (listener: () => void) => { load(); listeners.add(listener); return () => { listeners.delete(listener); }; };
  return () => [useSyncExternalStore(subscribe, () => value, () => allowed[0]), set] as const;
}

export type AdPayWith = "tokens" | "usd";
/** Whether budgets are shown in Tokens or dollars. */
export const useAdPayWith = remembered<AdPayWith>("riftn.ads.payWith", ["tokens", "usd"]);
/** Ads Manager opens simple; Advanced stays on for people who turned it on. */
export const useAdsMode = remembered<"easy" | "advanced">("riftn.ads.mode", ["easy", "advanced"]);
