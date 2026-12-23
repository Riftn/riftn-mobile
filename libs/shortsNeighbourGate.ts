import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * One Short at a time on phones that cannot load three at once.
 *
 * The Shorts viewer gives the Short on screen and both of its neighbours a
 * source, so a swipe lands on a clip that is already buffered. On most phones
 * that is free. On some Android phones (a Galaxy A17 reported "problem in
 * playing videos") the clip on screen sat in "loading" for 10-20 seconds while
 * its neighbours loaded, and only started once it had banked the whole ten
 * second buffer: the network was fine, it was waiting for the phone to give
 * it a decoder (and a share of the connection) that the two neighbours held.
 *
 * Once a phone shows that, it goes lean: neighbours only get a source after
 * the Short on screen is actually moving, so the clip being watched always
 * loads first and alone. The swipe after that is still preloaded, it just
 * starts buffering half a second later. The choice is kept on the phone so the
 * next launch starts lean.
 *
 * Every phone now waits for the landed Short a little (the viewer's own
 * timer, half a second at most), so the next clip's decoder and surface are
 * never built over the landed clip's first frames. A lean phone waits up to
 * WAIT_MS.
 */

const KEY = 'riftn.shortsOneAtATime';
/** Stuck Shorts in one app session before a phone goes lean. */
const STUCK_LIMIT = 2;
/** Neighbours are let through anyway if the Short on screen never starts. */
const WAIT_MS = 8000;

let lean = false;
let started = true;
let activeKey: unknown = null;
let stuckCount = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => { try { fn(); } catch { /* listener gone */ } });
}

function load() {
  if (loaded) return;
  loaded = true;
  if (Platform.OS !== 'android') return;
  AsyncStorage.getItem(KEY).then((value) => {
    if (value === '1' && !lean) { lean = true; emit(); }
  }).catch(() => {});
}

function markStarted() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (started) return;
  started = true;
  emit();
}

/** The Short now on screen. Its neighbours wait for it on a lean phone. */
export function noteActiveShort(key: unknown): void {
  load();
  if (activeKey === key) return;
  activeKey = key;
  if (timer) clearTimeout(timer);
  started = false;
  timer = setTimeout(markStarted, WAIT_MS);
  emit();
}

/** The Short on screen is playing, or has nothing to load (photo, lock card, failed). */
export function noteActiveShortStarted(key: unknown): void {
  if (key === activeKey) markStarted();
}

/** The Short on screen sat still for two seconds. */
export function noteActiveShortStuck(): void {
  if (Platform.OS !== 'android' || lean) return;
  stuckCount++;
  if (stuckCount < STUCK_LIMIT) return;
  lean = true;
  AsyncStorage.setItem(KEY, '1').catch(() => {});
  emit();
}

export function neighboursMayLoad(): boolean {
  return !lean || started;
}

/**
 * The Short whose neighbours may load now: the one on screen once it has
 * started (or waited WAIT_MS), otherwise null. Every phone waits for it.
 */
export function releasedShortKey(): unknown {
  return started ? activeKey : null;
}

export function useReleasedShortKey(): unknown {
  load();
  return useSyncExternalStore(subscribe, releasedShortKey, releasedShortKey);
}

export function isLeanShortsPhone(): boolean {
  return lean;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Tests only. */
export function resetShortsNeighbourGateForTests(): void {
  lean = false;
  started = true;
  activeKey = null;
  stuckCount = 0;
  loaded = false;
  if (timer) clearTimeout(timer);
  timer = null;
  listeners.clear();
}
