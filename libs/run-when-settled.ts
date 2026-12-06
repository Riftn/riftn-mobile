import { InteractionManager } from "react-native";
import { afterListsQuiet } from "./scrollActivity";

/**
 * Run `cb` once the current touch or animation has finished — or straight
 * away when nothing is in flight. Returns a cancel function.
 *
 * InteractionManager is absent under Jest's react-native mock, so it is read
 * defensively; and a screen with a looping animation never reports idle, so
 * the wait is backed by a timer. Same shape as libs/auto-translate-queue.
 */
export function runWhenSettled(cb: () => void, fallbackMs = 1500): () => void {
  // Android can report interactions complete while a list is still coasting.
  // Both paths through the race must respect the same drag/momentum owners.
  let queued = false;
  let cancelWork: (() => void) | undefined;
  const once = () => {
    if (queued) return;
    queued = true;
    clearTimeout(timer);
    cancelWork = afterListsQuiet(cb);
  };
  const manager = InteractionManager as typeof InteractionManager | undefined;
  const canSchedule = typeof manager?.runAfterInteractions === "function";
  const timer = setTimeout(once, canSchedule ? fallbackMs : 0);
  const task = canSchedule ? manager.runAfterInteractions(once) : undefined;
  return () => {
    queued = true;
    clearTimeout(timer);
    task?.cancel();
    cancelWork?.();
  };
}
