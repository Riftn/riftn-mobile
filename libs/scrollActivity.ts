/** One owner per mounted list. A trailing stop from another page cannot
 * release the visible page's deferred work, even during a tab swipe. */
type Listener = () => void;
const feeds = new Set<symbol>();
const panels = new Set<symbol>();
const listeners = new Set<Listener>();
const startListeners = new Set<Listener>();
const motionListeners = new Set<Listener>();
const idleListeners = new Set<Listener>();
const interruptions = new Set<Listener>();
let settledAt = -Infinity;

export const isFeedScrolling = () => feeds.size > 0;
export const isAnyListScrolling = () => isFeedScrolling() || panels.size > 0;

function subscribe(group: Set<Listener>, fn: Listener) {
  group.add(fn);
  return () => { group.delete(fn); };
}

export const subscribeFeedSettled = (fn: Listener) => subscribe(listeners, fn);
export const subscribeFeedScrollStart = (fn: Listener) => subscribe(startListeners, fn);
export const subscribeListsMoving = (fn: Listener) => subscribe(motionListeners, fn);
export const subscribeListsIdle = (fn: Listener) => subscribe(idleListeners, fn);
export const subscribeScrollInterruption = (fn: Listener) => subscribe(interruptions, fn);

/** Android can drop a gesture's end event when the app leaves the screen. */
export function interruptScrolling() {
  interruptions.forEach(fn => fn());
}

const defaultOwner = Symbol('standalone');
export function setFeedScrolling(moving: boolean, owner = defaultOwner, panel = false) {
  const group = panel ? panels : feeds;
  if (moving) {
    if (group.has(owner)) return;
    const started = !isAnyListScrolling();
    group.add(owner);
    if (started) motionListeners.forEach(fn => fn());
    if (!panel && group.size === 1) startListeners.forEach(fn => fn());
    return;
  }
  if (!group.delete(owner)) return;
  if (!panel && !feeds.size) {
    settledAt = Date.now();
    listeners.forEach(fn => fn());
  }
  if (!isAnyListScrolling()) idleListeners.forEach(fn => fn());
}

/** A stop tap can reach JS just after Android reports the momentum end. */
export const STOP_TAP_GRACE_MS = 150;
export function isFeedGliding(now = Date.now()): boolean {
  return isFeedScrolling() || now - settledAt < STOP_TAP_GRACE_MS;
}

export function captureScrollStopTouch(): boolean {
  return isFeedGliding();
}

export function __resetScrollActivityForTests(): void {
  feeds.clear();
  panels.clear();
  settledAt = -Infinity;
  listeners.clear();
  startListeners.clear();
  idleListeners.clear();
  motionListeners.clear();
  interruptions.clear();
}
