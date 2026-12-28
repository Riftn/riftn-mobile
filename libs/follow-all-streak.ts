/**
 * Notices someone following people one after another (follow suggestions,
 * lists, profiles), so the app can offer to follow a whole group in one go.
 * Same rules as web (src/lib/follow-all-streak.ts): ten follows in a row, each
 * within ten minutes of the last, raise the offer once per open; an unfollow
 * resets the run; "Not now" snoozes a week, finishing snoozes a day. The
 * "Follow all" button on the suggestions opens it any time.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const FOLLOW_ALL_RUN = 10;
const RUN_WINDOW_MS = 10 * 60 * 1000;
export const NOT_NOW_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
export const DONE_SNOOZE_MS = 24 * 60 * 60 * 1000;
const SNOOZE_KEY = 'dehub_follow_all_offer_snoozed_until';

let run = 0;
let lastAt = 0;
let offeredThisOpen = false;
let snoozedUntil = 0;
let snoozeLoaded = false;
const listeners = new Set<(manual: boolean) => void>();

AsyncStorage.getItem(SNOOZE_KEY)
  .then((v) => { snoozedUntil = Number(v) || 0; })
  .catch(() => {})
  .finally(() => { snoozeLoaded = true; });

export function subscribeFollowAllOffer(cb: (manual: boolean) => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function snoozeFollowAllOffer(ms: number) {
  snoozedUntil = Date.now() + ms;
  AsyncStorage.setItem(SNOOZE_KEY, String(snoozedUntil)).catch(() => {});
}

/** Called after every single follow that went through. */
export function noteFollow(now = Date.now()) {
  run = now - lastAt > RUN_WINDOW_MS ? 1 : run + 1;
  lastAt = now;
  if (run < FOLLOW_ALL_RUN || offeredThisOpen || !snoozeLoaded || snoozedUntil > now) return;
  offeredThisOpen = true;
  run = 0;
  listeners.forEach((cb) => cb(false));
}

/** An unfollow breaks the run. */
export function breakFollowRun() {
  run = 0;
}

/** The "Follow all" button: always opens. */
export function openFollowAllOffer() {
  listeners.forEach((cb) => cb(true));
}

/** Tests only. */
export function resetFollowAllStreak() {
  run = 0; lastAt = 0; offeredThisOpen = false; snoozedUntil = 0; snoozeLoaded = true;
}
