import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { makeMutable } from 'react-native-reanimated';

/**
 * How a fling comes to rest.
 *
 * Android lists glide on the system scroller, and some phones stretch its
 * last stretch out: the same flick that stops in about a second elsewhere
 * keeps creeping for almost two, the last half second of it a pixel at a
 * time. The glide itself stays the system's. Once a fling has slowed to
 * `settleSpeed`, the list is brought to rest along the curve below instead
 * (hooks/useFlingSettle).
 *
 * The curve: speed falls as a power of the time left,
 *   speed(left) = settleSpeed * left ^ settlePower      (left in seconds)
 * so a fling at exactly `settleSpeed` rests one second later, a slower one
 * sooner, and every fling ends on the same last frames.
 *
 * Tuning without a build, from a computer with the phone attached:
 *   adb shell am start -a android.intent.action.VIEW -d "dehub://scroll-tune/on"
 *   ... "dehub://scroll-tune/on/1370/1.1"   speed (dp/s) and power
 *   ... "dehub://scroll-tune/rate/0.98"     the system scroller's own rate
 *   ... "dehub://scroll-tune/log"           one line per settle in logcat
 *   ... "dehub://scroll-tune/off"
 */
export const FLING_SETTLE_PLATFORM = Platform.OS === 'android';

/** Off until it has been tuned on real phones. */
const DEFAULT_ON: boolean = false;
export const DEFAULT_SETTLE_SPEED = 1370;
export const DEFAULT_SETTLE_POWER = 1.1;

export const settleOn = makeMutable<boolean>(FLING_SETTLE_PLATFORM && DEFAULT_ON);
export const settleSpeed = makeMutable(DEFAULT_SETTLE_SPEED);
export const settlePower = makeMutable(DEFAULT_SETTLE_POWER);
export const settleLog = makeMutable<boolean>(false);

type Tune = { on: boolean; rate: number | undefined };
let tune: Tune = { on: FLING_SETTLE_PLATFORM && DEFAULT_ON, rate: undefined };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
const snapshot = () => tune;
function setTune(next: Tune) {
  if (next.on === tune.on && next.rate === tune.rate) return;
  tune = next;
  listeners.forEach((fn) => fn());
}

/** What a list needs to know on the React side. */
export function useFlingTune(): Tune {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Seconds a fling at `speed` (dp/s) takes to rest. */
export function settleTime(speed: number, atOneSecond: number, power: number): number {
  'worklet';
  return Math.pow(Math.abs(speed) / atOneSecond, 1 / power);
}

/** Distance (dp) still to travel with `left` seconds to go. */
export function settleDistance(left: number, atOneSecond: number, power: number): number {
  'worklet';
  if (left <= 0) return 0;
  return (atOneSecond * Math.pow(left, power + 1)) / (power + 1);
}

const inRange = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi;

/** Applies a dehub://scroll-tune/... link (libs/scrollTuneLink). Returns true when it was one. */
export function applyScrollTuneLink(url: string | null | undefined): boolean {
  const match = /^dehub:\/\/scroll-tune\/(on|off|rate|log)(?:\/([\d.]+))?(?:\/([\d.]+))?/i.exec(url ?? '');
  if (!match) return false;
  if (!FLING_SETTLE_PLATFORM) return true;
  const mode = match[1].toLowerCase();
  const a = Number(match[2]);
  const b = Number(match[3]);
  if (mode === 'log') {
    settleLog.value = true;
  } else if (mode === 'rate') {
    setTune({ on: tune.on, rate: inRange(a, 0.9, 0.999) ? a : undefined });
  } else if (mode === 'off') {
    settleOn.value = false;
    setTune({ on: false, rate: undefined });
  } else {
    settleSpeed.value = inRange(a, 200, 6000) ? a : DEFAULT_SETTLE_SPEED;
    settlePower.value = inRange(b, 0.5, 3) ? b : DEFAULT_SETTLE_POWER;
    settleOn.value = true;
    setTune({ on: true, rate: tune.rate });
  }
  return true;
}
