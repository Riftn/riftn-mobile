/**
 * Data Saver — mobile counterpart of web's `use-connection-quality.ts`.
 *
 * Same three-state contract as web so the two clients behave identically:
 *   pref 'on'   → always lite
 *   pref 'off'  → never lite
 *   pref 'auto' → lite only when the OS reports an expensive/very slow link
 *
 * Persisted device-locally under the same key name web uses (`dehub_lite_mode`),
 * in AsyncStorage rather than localStorage. This is deliberately NOT synced to
 * the server — it describes the device's connection, not the account.
 *
 * `liteMode` trims what loads ahead (the next Shorts, photo slides). Feed
 * videos stop playing by themselves on `holdAutoplay` only: every mobile
 * connection counts as metered, so sharing `liteMode` left the feed still for
 * anyone away from Wi-Fi who never switched Data Saver on.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isLowLadder } from '../libs/low-ladder';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

const LITE_KEY = 'dehub_lite_mode';

export type DataSaverPref = 'on' | 'off' | 'auto';

let cachedPref: DataSaverPref = 'auto';
let cachedAutoSlow = false;
let cachedVerySlow = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => {
    try { l(); } catch {}
  });
}

/**
 * Mirrors web's `autoSlow`. Web deliberately does not treat '3g' as slow —
 * high-latency-but-capable broadband gets bucketed there and silently loses
 * autoplay. Keeping the same rule here: only an explicitly metered/expensive
 * connection or true 2g counts.
 */
function computeAutoSlow(state: NetInfoState): boolean {
  const details: any = state.details ?? {};
  return details.isConnectionExpensive === true || isVerySlow(state);
}

/** A link that can't carry video at all. */
function isVerySlow(state: NetInfoState): boolean {
  return (state.details as any)?.cellularGeneration === '2g';
}

let initialised = false;
function init() {
  if (initialised) return;
  initialised = true;

  AsyncStorage.getItem(LITE_KEY)
    .then((v) => {
      cachedPref = v === 'on' || v === 'off' ? v : 'auto';
      emit();
    })
    .catch(() => {});

  NetInfo.addEventListener((state) => {
    const next = computeAutoSlow(state);
    const verySlow = isVerySlow(state);
    if (next !== cachedAutoSlow || verySlow !== cachedVerySlow) {
      cachedAutoSlow = next;
      cachedVerySlow = verySlow;
      emit();
    }
  });
}

export function setDataSaverPref(pref: DataSaverPref) {
  cachedPref = pref;
  emit();
  AsyncStorage.setItem(LITE_KEY, pref).catch(() => {});
}

/** Non-hook read, for call sites outside React (timers, imperative guards). */
export function isLiteMode(): boolean {
  return cachedPref === 'on' ? true : cachedPref === 'off' ? false : cachedAutoSlow;
}

/** Data Saver is on, or the link is too slow for video: feed videos wait for a tap, unless they come small. */
export function isAutoplayHeld(): boolean {
  return cachedPref === 'on' || (cachedPref === 'auto' && cachedVerySlow);
}

/** This video is served in its smallest quality, which Data Saver lets play by itself. A 2g link carries no video. */
export function playsSmall(url: string | null | undefined): boolean {
  return isLowLadder(url) && !cachedVerySlow;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const readPref = () => cachedPref;

/** Only the part that decides what a feed video loads, so a card re-renders for nothing else. */
export function useAutoplayHeld(): boolean {
  init();
  return useSyncExternalStore(subscribe, isAutoplayHeld, isAutoplayHeld);
}

export function useDataSaver(): { liteMode: boolean; holdAutoplay: boolean; pref: DataSaverPref } {
  init();
  const liteMode = useSyncExternalStore(subscribe, isLiteMode, isLiteMode);
  const holdAutoplay = useSyncExternalStore(subscribe, isAutoplayHeld, isAutoplayHeld);
  const pref = useSyncExternalStore(subscribe, readPref, readPref);
  return { liteMode, holdAutoplay, pref };
}
