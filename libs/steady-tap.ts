import type { GestureResponderEvent } from "react-native";

/** A thumb that travels further than this was sliding, not tapping. */
export const TAP_SLOP = 10;
/** A touch this soon after the list last moved was put down to stop it. */
export const SCROLL_REST_MS = 120;
/** Past this, the last touch says nothing about the press (VoiceOver sends no touch). */
const TOUCH_MEMORY_MS = 500;

/**
 * Tells a real tap on a list row from a brush. A press counts anywhere the
 * finger lets go inside the row, so a sideways slide, or the touch that stops a
 * scrolling list, opened whatever was under it.
 */
export function createSteadyTap(now: () => number = Date.now) {
  let lastScroll = -Infinity;
  let lastTouch = -Infinity;
  let down = false;
  let brushed = false;
  let x = 0;
  let y = 0;
  const lift = () => { down = false; lastTouch = now(); };
  return {
    noteScroll: () => { lastScroll = now(); },
    touches: {
      onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
        down = true;
        lastTouch = now();
        x = nativeEvent.pageX;
        y = nativeEvent.pageY;
        brushed = lastTouch - lastScroll < SCROLL_REST_MS;
      },
      onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
        if (Math.hypot(nativeEvent.pageX - x, nativeEvent.pageY - y) > TAP_SLOP) brushed = true;
      },
      onTouchEnd: lift,
      onTouchCancel: lift,
    },
    isSteady: () => !brushed || (!down && now() - lastTouch > TOUCH_MEMORY_MS),
  };
}
