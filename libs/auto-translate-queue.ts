/**
 * Auto-translate scheduling
 * =========================
 * Auto-translation decorates the feed; it must never compete with loading it.
 *
 * Left unscheduled, every card that mounts fires its own request during the
 * initial render pass, so opening the feed means a dozen-plus translate calls
 * racing the feed query, the avatars and the video for the same connections —
 * which on a phone is most of the reason a screen feels slow to appear.
 *
 * So nothing queued here starts until the interactions in flight have settled,
 * and after that only a few run at a time. Anything the reader asks for by
 * pressing the button skips this entirely and goes out immediately.
 *
 * This is web's queue in `TranslatableText.tsx` ported to React Native, with
 * `InteractionManager.runAfterInteractions` standing in for the browser's
 * `requestIdleCallback`/`window.load` pair.
 *
 * @module libs/auto-translate-queue
 */

import { InteractionManager } from 'react-native';
import { isAnyListScrolling, subscribeListsIdle } from './scrollActivity';

/** Matches web's AUTO_TRANSLATE_CONCURRENCY. */
const AUTO_TRANSLATE_CONCURRENCY = 3;
/** A chat is read as it arrives, so its lines may use two more. */
const CHAT_TRANSLATE_CONCURRENCY = 5;
/** Waits before a line that failed is asked for again; after these it stays as written. */
export const AUTO_RETRY_WAITS = [4000, 20000, 60000];

type QueuedJob = { run: () => Promise<unknown>; cancelled: boolean; chat: boolean };

const queue: QueuedJob[] = [];
let inFlight = 0;
let drainScheduled = false;
let stopWaiting: (() => void) | undefined;

const hasRoom = () => inFlight < (queue[0]?.chat ? CHAT_TRANSLATE_CONCURRENCY : AUTO_TRANSLATE_CONCURRENCY);

function whenIdle(cb: () => void, timeout: number): void {
  // Guarded rather than called directly: InteractionManager is absent under
  // Jest's react-native mock, and a scheduler that throws on import would take
  // the feed down with it. Called as a method, not a detached reference, so a
  // future implementation that leans on `this` keeps working.
  const manager = InteractionManager as typeof InteractionManager | undefined;
  if (manager && typeof manager.runAfterInteractions === 'function') {
    // A screen with a looping animation never reports idle, so back the wait
    // with a timer: translations should still land rather than wait forever.
    let settled = false;
    const once = () => {
      if (settled) return;
      settled = true;
      cb();
    };
    manager.runAfterInteractions(once);
    setTimeout(once, timeout);
    return;
  }
  setTimeout(cb, 200);
}

function drain(): void {
  if (drainScheduled) return;
  if (queue.length === 0 || !hasRoom()) return;

  drainScheduled = true;
  whenIdle(() => {
    // Native momentum can outlast the touch and the idle fallback timer.
    // Recheck after scheduling so a swipe begun during the wait also wins.
    if (isAnyListScrolling()) {
      stopWaiting = subscribeListsIdle(() => {
        stopWaiting?.();
        stopWaiting = undefined;
        drainScheduled = false;
        drain();
      });
      return;
    }
    drainScheduled = false;
    while (hasRoom()) {
      const job = queue.shift();
      if (!job) break;
      // Cards scroll out of an infinite feed faster than a queue drains; a job
      // whose component is gone should cost nothing.
      if (job.cancelled) continue;
      inFlight++;
      job
        .run()
        .catch(() => {})
        .then(() => {
          inFlight--;
          drain();
        });
    }
    if (queue.length > 0) drain();
  }, queue[0].chat ? 300 : 2000);
}

/**
 * Queue an auto-translation. Chat lines go first, the newest before the older
 * ones: that is the line being read.
 *
 * @returns a cancel function to call on unmount.
 */
export function queueAutoTranslate(run: () => Promise<unknown>, chat = false): () => void {
  const job: QueuedJob = { run, cancelled: false, chat };
  if (chat) queue.unshift(job);
  else queue.push(job);
  drain();
  return () => {
    job.cancelled = true;
  };
}

/** Test seam: drop anything still waiting. */
export function __resetAutoTranslateQueue(): void {
  stopWaiting?.();
  stopWaiting = undefined;
  queue.length = 0;
  inFlight = 0;
  drainScheduled = false;
}
