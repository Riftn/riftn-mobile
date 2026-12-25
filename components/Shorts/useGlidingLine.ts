import { useEffect, useRef } from "react";
import { Animated, Easing } from "react-native";

/** A step the clock makes while simply playing on; anything longer is a jump. */
const MAX_STEP_SECONDS = 1.5;
/** Seconds the line may be off the clock before it is steered back. */
const DRIFT_SECONDS = 0.15;
/** Steering back is spread over this long, so the line only slows or hurries a little. */
const STEER_MS = 1200;
/** One uninterrupted run. Each native start holds the line for a frame, so starts are rare. */
const RUN_MS = 20_000;
/** The clock ticks every 250 ms while playing: this long without one is a pause. */
const QUIET_MS = 420;
/** Steps back this small are the player repeating itself, not a seek. */
const REPEAT_SECONDS = 0.5;
/** A pause noticed this late means the app was busy: its ticks are still in the queue. */
const LATE_MS = 100;

/**
 * The playback line of a short. The clock ticks four times a second, and a
 * line that chased each tick stopped and started with it. This one flows by
 * itself at the speed the video plays and only listens to the clock to check
 * it is still in the right place. A drag, a jump, a loop or a restart lands at
 * once, and it rests when the clock goes quiet. The clock itself stays as it
 * is: the time label and the subtitles read it and must not hear every frame.
 */
export function useGlidingLine(
  clock: Animated.Value,
  durationRef: { readonly current: number },
  heldRef: { readonly current: boolean },
): Animated.Value {
  const line = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let last = 0;
    let heardAt = 0;
    let speed = 1;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    // Where the line is comes from its own run: a native run is not read back.
    let run: { from: number; to: number; at: number; ms: number } | null = null;
    let rest = 0;
    const where = (now: number) =>
      run ? run.from + (run.to - run.from) * Math.min(1, (now - run.at) / run.ms) : rest;
    const land = (value: number) => {
      run = null;
      rest = value;
      line.stopAnimation();
      line.setValue(value);
    };
    const flow = (now: number, to: number, ms: number) => {
      const from = where(now);
      // Ahead of the clock it waits for it: going back would show.
      const target = Math.max(from, to);
      run = { from, to: target, at: now, ms };
      Animated.timing(line, { toValue: target, duration: ms, easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start();
    };
    const id = clock.addListener(({ value }) => {
      const now = Date.now();
      const total = durationRef.current;
      const step = (value - last) * total;
      const gap = now - heardAt;
      // Slow phones send the same moment twice, or one slightly behind. Landing
      // on it pulled the line back and let it run again, seen as a flicker. A
      // video that stalls while it starts does the same with the line at rest.
      if (!heldRef.current && total > 0 && step <= 0 && step > -REPEAT_SECONDS && value > 0) return;
      last = value;
      heardAt = now;
      clearTimeout(quiet);
      if (heldRef.current || !(total > 0) || !(step > 0) || step > MAX_STEP_SECONDS) {
        land(value);
        return;
      }
      const settle = () => {
        rest = where(Date.now());
        run = null;
        line.stopAnimation();
      };
      quiet = setTimeout(() => {
        if (Date.now() - now > QUIET_MS + LATE_MS) quiet = setTimeout(settle, LATE_MS);
        else settle();
      }, QUIET_MS);
      // Ticks land early or late, so the speed settles over several of them.
      if (gap > 150 && gap < QUIET_MS) speed += (Math.min(4, Math.max(0.25, (step / gap) * 1000)) - speed) * 0.2;
      const off = (where(now) - value) * total;
      if (Math.abs(off) > DRIFT_SECONDS * Math.max(1, speed)) {
        flow(now, Math.min(1, value + ((STEER_MS / 1000) * speed) / total), STEER_MS);
      } else if (!run || now > run.at + run.ms - QUIET_MS) {
        const left = (((1 - value) * total) / speed) * 1000;
        const ms = Math.max(1, Math.min(RUN_MS, left));
        flow(now, value + (1 - value) * (ms / Math.max(1, left)), ms);
      }
    });
    return () => {
      clearTimeout(quiet);
      clock.removeListener(id);
      line.stopAnimation();
    };
  }, [clock, line, durationRef, heldRef]);
  return line;
}
