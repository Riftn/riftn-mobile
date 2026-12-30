import { useEffect } from "react";
import type { Animated } from "react-native";
import { notePageBackHalf, subscribePageEvents } from "../libs/returnTrip";

const HALF = 0.5;

/**
 * Says when a page being swiped back is half way out, which is where the menu
 * it was opened from may come up again (see libs/returnTrip).
 *
 * Listens only while such a swipe is under way: every listened frame crosses
 * from the UI thread to JS. A swipe that is let go plays the page's arrival,
 * which runs the same values from 0 to 1 with `closing` at 0, and its last
 * value can land before `closing` does, so neither counts.
 * Nor does a page only being covered (`goingForward`): on iPhone the photo
 * picker or a full-screen editor over it looks like it is leaving too.
 */
export function useBackHalfway(key: string | undefined, progress: Animated.Value, closing: Animated.Value, goingForward: Animated.Value) {
  useEffect(() => {
    if (!key) return;
    let stop: (() => void) | null = null;
    const off = subscribePageEvents((event) => {
      if (event.kind === "shown") return;
      stop?.();
      stop = null;
      if (event.kind !== "back-start" || event.key !== key) return;
      let leaving = true;
      const closingId = closing.addListener(({ value }) => { leaving = value > 0; });
      let covered = false;
      const forwardId = goingForward.addListener(({ value }) => { covered = value > 0; });
      const progressId = progress.addListener(({ value }) => {
        if (leaving && !covered && value >= HALF && value < 1) notePageBackHalf(key);
      });
      stop = () => {
        closing.removeListener(closingId);
        goingForward.removeListener(forwardId);
        progress.removeListener(progressId);
      };
    });
    return () => {
      off();
      stop?.();
    };
  }, [key, progress, closing, goingForward]);
}
