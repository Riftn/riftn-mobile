/** One owner per mounted list. A trailing stop from another page cannot
 * release the visible page's deferred work, even during a tab swipe. */
type Listener = () => void;
const feeds = new Set<symbol>();
const panels = new Set<symbol>();
const listeners = new Set<Listener>();
const startListeners = new Set<Listener>();
// Ambient rendering can yield on first contact, before a drag is recognised.
// A tap must never mark a list as scrolling or defer foreground work.
const contactListeners = new Set<Listener>();
export const subscribeFeedContact = (fn: Listener) => subscribe(contactListeners, fn);
export const notifyFeedContact = () => contactListeners.forEach(fn => fn());
const motionListeners = new Set<Listener>();
const idleListeners = new Set<Listener>();
const interruptions = new Set<Listener>();
let settledAt = -Infinity;
let lastListStop = -Infinity;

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
  if (!isAnyListScrolling()) lastListStop = Date.now();
  if (!panel && !feeds.size) {
    settledAt = Date.now();
    listeners.forEach(fn => fn());
  }
  if (!isAnyListScrolling()) {
    idleListeners.forEach(fn => fn());
    scheduleDrain();
  }
}

// Optional work shares one wake-up. A second flick restarts the quiet period,
// including a flick that begins AND finishes between timer callbacks. Keep
// unrelated timers and user actions outside this queue.
export const LIST_QUIET_MS = 180;
const backlog = new Set<Listener>();
let wake: ReturnType<typeof setTimeout> | undefined;
export function remainingListQuietMs(interval = LIST_QUIET_MS): number {
  return Math.max(0, Math.min(interval, lastListStop + interval - Date.now()));
}

function scheduleDrain(minDelay = 0) {
  if (!backlog.size || wake !== undefined || isAnyListScrolling()) return;
  wake = setTimeout(drain, Math.max(minDelay, remainingListQuietMs()));
}

function drain() {
  wake = undefined;
  if (isAnyListScrolling()) return;
  if (remainingListQuietMs() > 0) return scheduleDrain();
  const started = Date.now();
  let n = 0;
  try {
    for (const job of backlog) {
      backlog.delete(job);
      job();
      if (++n >= 4 || Date.now() - started >= 4 || isAnyListScrolling()) break;
    }
  } finally {
    scheduleDrain(16);
  }
}

/** Runs immediately if already quiet. Cancel when the owning view disappears. */
export function afterListsQuiet(work: Listener): () => void {
  if (!isAnyListScrolling() && remainingListQuietMs() <= 0 && !backlog.size) {
    work();
    return () => {};
  }
  return enqueueAfterQuiet(work);
}

function enqueueAfterQuiet(work: Listener) {
  const job = () => work();
  backlog.add(job);
  scheduleDrain();
  return () => {
    backlog.delete(job);
    if (!backlog.size && wake !== undefined) {
      clearTimeout(wake);
      wake = undefined;
    }
  };
}

// Share one restart across decorative loops. A second flick during the quiet
// period leaves them paused, including when a panel takes over from a feed.
const ambient = new Set<Listener>();
let cancelResume: (() => void) | undefined;
export const isAmbientHeld = () =>
  !!cancelResume || isAnyListScrolling() || remainingListQuietMs() > 0;

function holdAmbient() {
  if (cancelResume) return;
  cancelResume = enqueueAfterQuiet(() => {
    cancelResume = undefined;
    ambient.forEach(fn => fn());
  });
  ambient.forEach(fn => fn());
}

export function subscribeAmbientHold(fn: Listener) {
  if (!ambient.size) {
    motionListeners.add(holdAmbient);
    // The first loop may mount partway through a fling or just after lift.
    if (isAmbientHeld()) holdAmbient();
  }
  ambient.add(fn);
  return () => {
    ambient.delete(fn);
    if (ambient.size) return;
    motionListeners.delete(holdAmbient);
    cancelResume?.();
    cancelResume = undefined;
  };
}

/** A stop tap can reach JS just after Android reports the momentum end. */
export const STOP_TAP_GRACE_MS = 150;
export function isFeedGliding(now = Date.now()): boolean {
  return isFeedScrolling() || now - settledAt < STOP_TAP_GRACE_MS;
}

export function captureScrollStopTouch(): boolean {
  return isFeedGliding();
}

// How fast (dp/s) each mounted feed is moving right now, from lists that can
// tell (the Android fling settle). Lists that can't fall back to isFeedGliding.
const speedProbes = new Set<() => number>();
export function registerFeedSpeedProbe(probe: () => number): () => void {
  speedProbes.add(probe);
  return () => { speedProbes.delete(probe); };
}
let stoppedAt = -Infinity;
let stoppedSpeed = 0;
/** A finger stopped a moving feed; how fast it was going just before. */
export function noteFeedStopped(speed: number): void {
  stoppedAt = Date.now();
  stoppedSpeed = speed;
}
/** Faster than this, a tap on the feed is read as "stop", not as a press. */
export const TAP_STOPS_FEED_SPEED = 400;
const STOPPED_TAP_MS = 300;
/**
 * Is the feed moving too fast for a tap on it to mean anything but "stop"?
 * Once it has slowed to a crawl or stopped, it is not: a heart tap then counts
 * at once instead of waiting out the rest of the glide.
 */
export function feedTooFastToTap(now = Date.now()): boolean {
  if (!speedProbes.size) return isFeedGliding(now);
  if (now - stoppedAt < STOPPED_TAP_MS && stoppedSpeed > TAP_STOPS_FEED_SPEED) return true;
  for (const probe of speedProbes) if (probe() > TAP_STOPS_FEED_SPEED) return true;
  return false;
}

export function __resetScrollActivityForTests(): void {
  ambient.clear();
  cancelResume = undefined;
  feeds.clear();
  panels.clear();
  settledAt = lastListStop = -Infinity;
  speedProbes.clear();
  stoppedAt = -Infinity;
  stoppedSpeed = 0;
  backlog.clear();
  if (wake !== undefined) clearTimeout(wake);
  wake = undefined;
  listeners.clear();
  startListeners.clear();
  idleListeners.clear();
  motionListeners.clear();
  interruptions.clear();
}
