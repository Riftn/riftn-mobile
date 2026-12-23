import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

/** A step the clock makes while simply playing on; anything longer is a jump. */
const MAX_STEP_SECONDS = 1.5;

/**
 * The playback line of a short. The clock ticks four times a second, which on
 * a short clip moved the line in visible hops. This follows the same clock but
 * glides from one tick to the next. A drag, a jump, a loop or a restart still
 * lands at once. The clock itself stays as it is: the time label and the
 * subtitles read it and must not hear every frame.
 */
export function useGlidingLine(
  clock: Animated.Value,
  durationRef: { readonly current: number },
  heldRef: { readonly current: boolean },
): Animated.Value {
  const line = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let last = 0;
    let at = 0;
    const id = clock.addListener(({ value }) => {
      const now = Date.now();
      const step = (value - last) * durationRef.current;
      const gap = now - at;
      last = value;
      at = now;
      if (heldRef.current || !(step > 0) || step > MAX_STEP_SECONDS) {
        line.stopAnimation();
        line.setValue(value);
        return;
      }
      Animated.timing(line, {
        toValue: value, duration: Math.max(150, Math.min(400, gap)), easing: Easing.linear,
        useNativeDriver: true, isInteraction: false,
      }).start();
    });
    return () => { clock.removeListener(id); line.stopAnimation(); };
  }, [clock, line, durationRef, heldRef]);
  return line;
}
