/**
 * Which ringtone this phone plays for an incoming call. Kept on the phone, not
 * on the account: a sound you add never leaves it.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";
import { systemRingtoneSupported } from "../modules/call-screen";
import { isRingtoneId, RING_SECONDS, type RingtoneId } from "./ringtone-tones";

/** A ringtone made from your own file or a song on Riftn. */
export interface OwnRingtone {
  id: string;
  title: string;
  start: number;
  length: number;
  fadeIn: boolean;
  vibrate: boolean;
  /** Name of the copy kept on this phone. Not its full path: iPhone moves the folder on every update. */
  file?: string;
  /** The song's link, for when no copy could be kept. */
  url?: string;
}

export type RingtonePick = "phone" | RingtoneId | "own";
export interface RingtoneState {
  /** Unset until you pick one. */
  pick?: RingtonePick;
  own?: OwnRingtone;
}

const KEY = "riftn.ringtone";
const listeners = new Set<() => void>();
let state: RingtoneState = {};
let ready = false;
let loading: Promise<void> | undefined;

function parse(text: string | null): RingtoneState {
  if (!text) return {};
  try {
    const value = JSON.parse(text) as Partial<RingtoneState>;
    const from = value.own;
    const own = from && typeof from.id === "string" && typeof from.title === "string" && (from.file || from.url)
      ? {
        id: from.id, title: from.title, file: from.file, url: from.url,
        start: Math.max(0, Number(from.start) || 0),
        length: Math.min(RING_SECONDS, Math.max(1, Number(from.length) || RING_SECONDS)),
        fadeIn: !!from.fadeIn, vibrate: from.vibrate !== false,
      }
      : undefined;
    const known = value.pick === "phone" || isRingtoneId(value.pick) || (value.pick === "own" && !!own);
    return { pick: known ? value.pick : undefined, own };
  } catch {
    return {};
  }
}

function publish(next: RingtoneState) {
  state = next;
  ready = true;
  listeners.forEach(listener => listener());
}

/** Read the saved pick once, early enough for the first call. */
export function loadRingtone(): Promise<void> {
  if (ready) return Promise.resolve();
  loading ??= AsyncStorage.getItem(KEY)
    .then(text => { if (!ready) publish(parse(text)); })
    .catch(() => {})
    .finally(() => { loading = undefined; });
  return loading;
}

export const readRingtone = (): RingtoneState => state;

export async function saveRingtone(next: RingtoneState): Promise<boolean> {
  const before = state;
  publish(next);
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    if (state === next) publish(before);
    return false;
  }
}

/** The pick as Settings shows it: the phone's own ringtone where the app can use it. */
export function shownPick(saved: RingtoneState): RingtonePick {
  return saved.pick ?? (systemRingtoneSupported() ? "phone" : "riftn");
}

/** True while calls ring with the phone's own ringtone, not one played by the app. */
export const ringsLikePhone = (): boolean => !state.pick || state.pick === "phone";

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useRingtone(): RingtoneState {
  const saved = useSyncExternalStore(subscribe, readRingtone);
  useEffect(() => { void loadRingtone(); }, []);
  return saved;
}
