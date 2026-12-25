import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CHRISTMAS_INTRO_SEEN_KEY,
  christmasIntroSeenOnAccount,
  christmasIntroSeenValue,
  christmasSeason,
} from "../../libs/christmasIntro";

/**
 * The December intro plays once per person each season. This phone keeps
 * `riftn.xmasIntroSeen` (AsyncStorage) and the account keeps
 * `customs.xmasIntroSeen` (both the year, same keys as web).
 * ChristmasIntroOnce feeds in the account and writes plays back to it.
 */

let accountCustoms: Record<string, unknown> | null | undefined;
let startedAt = 0;
const claimListeners = new Set<() => void>();

/** Told when the intro starts on this phone, so the account write can follow. */
export function onChristmasIntroClaimed(listener: () => void): () => void {
  claimListeners.add(listener);
  return () => { claimListeners.delete(listener); };
}

/** Latest account customs, or undefined when signed out / not loaded yet. */
export function setChristmasAccountCustoms(customs: Record<string, unknown> | null | undefined): void {
  accountCustoms = customs;
}

/** When the intro started on this open (0 if it has not). */
export function christmasIntroStartedAt(): number {
  return startedAt;
}

export async function christmasIntroSeenHere(now: Date = new Date()): Promise<boolean> {
  const v = await AsyncStorage.getItem(CHRISTMAS_INTRO_SEEN_KEY).catch(() => null);
  return startedAt > 0 || christmasIntroSeenValue(v, now);
}

export function markChristmasIntroSeen(now: Date = new Date()): void {
  AsyncStorage.setItem(CHRISTMAS_INTRO_SEEN_KEY, christmasSeason(now)).catch(() => {});
}

/**
 * Called right before the intro shows: false if this phone or the account
 * has seen it this season, otherwise marks it seen (so closing it mid-way
 * still counts) and returns true. Never waits on the network.
 */
export async function claimChristmasIntroOnce(now: Date = new Date()): Promise<boolean> {
  if (christmasIntroSeenOnAccount(accountCustoms, now)) {
    markChristmasIntroSeen(now);
    return false;
  }
  if (await christmasIntroSeenHere(now)) return false;
  startedAt = Date.now();
  markChristmasIntroSeen(now);
  for (const l of claimListeners) l();
  return true;
}
