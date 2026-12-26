import { useCallback, useEffect, useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { haptic } from "../libs/haptics";

/**
 * Hold this long without moving before a drag counts. A scroll moves sooner.
 * Just past a line's own long press (300), so that has already been handed over.
 */
export const CLEAR_HOLD_MS = 350;
/** How far the held finger then travels to clear the screen. */
export const CLEAR_DRAG = 32;
const STILL = 10;

/** The part of the chat, measured from its top edge, that takes the hold and drag. */
export const clearZone = (height: number) => Math.min(96, height * 0.35);

/**
 * Hold still near the top of the live chat, then drag, to clear the screen.
 * A finger that moves before the hold is up is a scroll, and stays one. A line
 * held there opens its menu when the finger lifts, so the drag comes first:
 * hand the opening to `defer`, which returns false when it should open now.
 */
export function useHoldDragClear(height: number, onClear?: () => void) {
  const latest = useRef({ height, onClear });
  latest.current = { height, onClear };
  const press = useRef<{ x: number; y: number; held: boolean; timer: ReturnType<typeof setTimeout>; open?: () => void } | null>(null);
  const on = !!onClear;

  const stop = useCallback(() => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const gesture = useMemo(() => !on ? null : Gesture.Pan().runOnJS(true).manualActivation(true)
    .onTouchesDown((e, state) => {
      stop();
      const touch = e.allTouches[0];
      if (e.numberOfTouches !== 1 || !touch || touch.y > clearZone(latest.current.height)) return state.fail();
      const now = {
        x: touch.absoluteX, y: touch.absoluteY, held: false,
        // Held, so the finger is ours from here: the list, a swipe to reply and
        // the pager let go before it moves, not a few pixels into the drag.
        timer: setTimeout(() => { now.held = true; haptic.select(); state.activate(); }, CLEAR_HOLD_MS),
      };
      press.current = now;
    })
    .onTouchesMove((e, state) => {
      const now = press.current;
      const touch = e.allTouches[0];
      if (!now || !touch) return;
      const far = Math.hypot(touch.absoluteX - now.x, touch.absoluteY - now.y);
      if (!now.held) {
        if (far > STILL) { stop(); state.fail(); }
        return;
      }
      if (far < CLEAR_DRAG) return;
      stop();
      state.end();
      latest.current.onClear?.();
    })
    .onTouchesUp((_e, state) => {
      const open = press.current?.open;
      stop();
      state.end();
      open?.();
    })
    .onTouchesCancelled(stop), [on, stop]);

  const defer = useCallback((open: () => void) => {
    if (!press.current) return false;
    press.current.open = open;
    return true;
  }, []);

  return { gesture, defer };
}
