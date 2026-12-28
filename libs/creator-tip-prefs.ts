import { useCallback, useEffect, useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { tipWeek, type TipPace } from "./creator-tip";

/** How often a creator wants tips and the last one they closed, per account on this phone. */
export interface TipPrefs { pace: TipPace; closedWeek: number }

const DEFAULTS: TipPrefs = { pace: "week", closedWeek: -1 };
const keyFor = (wallet: string) => `dehub_creator_tips:${wallet}`;
const cache = new Map<string, TipPrefs>();
const listeners = new Set<() => void>();

async function load(wallet: string) {
  let saved: Partial<TipPrefs> | null = null;
  try { saved = JSON.parse((await AsyncStorage.getItem(keyFor(wallet))) ?? "null"); } catch { /* weekly tips */ }
  if (cache.has(wallet)) return;
  cache.set(wallet, {
    pace: saved?.pace === "month" || saved?.pace === "off" ? saved.pace : "week",
    closedWeek: typeof saved?.closedWeek === "number" ? saved.closedWeek : -1,
  });
  listeners.forEach((listener) => listener());
}

function write(wallet: string, change: Partial<TipPrefs>) {
  const next = { ...(cache.get(wallet) ?? DEFAULTS), ...change };
  cache.set(wallet, next);
  void AsyncStorage.setItem(keyFor(wallet), JSON.stringify(next)).catch(() => undefined);
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** `prefs` is null until the phone's saved choice has been read. */
export function useCreatorTipPrefs(address: string | null | undefined) {
  const wallet = address?.toLowerCase() ?? "";
  const read = () => (wallet ? cache.get(wallet) ?? null : null);
  const prefs = useSyncExternalStore(subscribe, read, read);
  useEffect(() => { if (wallet && !cache.has(wallet)) void load(wallet); }, [wallet]);
  const close = useCallback(() => { if (wallet) write(wallet, { closedWeek: tipWeek(Date.now()) }); }, [wallet]);
  const setPace = useCallback((pace: TipPace) => { if (wallet) write(wallet, { pace }); }, [wallet]);
  return { prefs, close, setPace };
}
