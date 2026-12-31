import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { runOnJS, scrollTo, useAnimatedRef, useEvent, useSharedValue } from 'react-native-reanimated';
import {
  FLING_SETTLE_PLATFORM,
  settleDistance,
  settleLog,
  settleOn,
  settlePower,
  settleSpeed,
  settleTime,
  useFlingTune,
} from '../libs/flingSettle';
import { noteFeedStopped, registerFeedSpeedProbe } from '../libs/scrollActivity';

const IDLE = 0;
/** The finger is up and the system scroller is gliding. */
const GLIDE = 1;
/** The last stretch, placed frame by frame from here. */
const SETTLE = 2;
/** This fling is left to the system all the way (it ends at an edge). */
const LEFT = 3;

const EVENTS = ['onScroll', 'onScrollBeginDrag', 'onScrollEndDrag', 'onMomentumScrollEnd'];
/** Slower than this (dp/s) there is nothing left to shape. */
const MIN_SPEED = 30;
/** A glide with no scroll event for this long (ms) has ended. */
const GLIDE_SILENCE_MS = 400;
/** A placed offset and the offset reported back agree within this (dp). */
const SAME_OFFSET = 0.6;
/** A move this large (dp) that was not ours is a jump, not a correction. */
const JUMP = 150;
/** Placed offsets kept to recognise our own scroll events, which trail by a few frames. */
const KEPT = 8;

function logSettle(speed: number, seconds: number, distance: number) {
  console.warn(`[settle] ${Math.round(speed)} dp/s, rests in ${seconds.toFixed(2)}s over ${Math.round(distance)} dp`);
}

/** With the log switch on: what was placed and what came back, one settle per report. */
function logTrace(steps: number[]) {
  const names = ['take', 'put', 'ours', 'other', 'drag', 'end', 'glide'];
  let line = '[settle]';
  for (let i = 0; i + 2 < steps.length; i += 3) {
    line += ` ${names[steps[i]]}:${steps[i + 1].toFixed(1)}@${Math.round(steps[i + 2])}`;
    if (line.length > 700) {
      console.warn(line);
      line = '[settle]';
    }
  }
  console.warn(line);
}

type ScrollHandle = { getNativeScrollRef?: () => unknown } | null;

/**
 * Brings a vertical list's fling to rest along libs/flingSettle's curve.
 *
 * The system scroller runs the fling until it has slowed to the settle speed.
 * From there the offset is placed every frame on the UI thread, which stops
 * the system scroller, so the two never drive the list together. A row that
 * changes height above the viewport still moves the offset under us (the
 * list's own position keeping): that move is read back from the next scroll
 * event and carried, so the post being read stays put.
 *
 * A finger on the list ends it: `cancel` from the list's onTouchStart, and the
 * drag itself on the UI thread. Momentum-end still comes from the scroll view,
 * a few frames after the last placed offset.
 */
export function useFlingSettle(listRef: RefObject<ScrollHandle | unknown>) {
  const tune = useFlingTune();
  const scrollRef = useAnimatedRef<any>();
  const attached = useRef<unknown>(null);

  const phase = useSharedValue(IDLE);
  const looping = useSharedValue(false);
  /** Timestamp of the frame being built, 0 while no loop runs. */
  const frameAt = useSharedValue(0);
  const eventAt = useSharedValue(0);
  const maxY = useSharedValue(0);
  // The last three glide samples, newest first.
  const y0 = useSharedValue(0);
  const y1 = useSharedValue(0);
  const y2 = useSharedValue(0);
  const t0 = useSharedValue(0);
  const t1 = useSharedValue(0);
  const t2 = useSharedValue(0);
  const samples = useSharedValue(0);
  const wasFast = useSharedValue(false);
  // The settle: where it rests, when it began, how long it takes.
  const restY = useSharedValue(0);
  const direction = useSharedValue(1);
  const beganAt = useSharedValue(0);
  const duration = useSharedValue(0);
  // Placed offsets, newest first, and how many were placed since the one last reported back.
  const placed = useSharedValue<number[]>([]);
  const unreported = useSharedValue(0);
  const confirmed = useSharedValue(false);
  const lastWasOurs = useSharedValue(false);
  /** How fast the list is moving now (dp/s), refreshed every frame of a fling. */
  const motion = useSharedValue(0);
  const trace = useSharedValue<number[]>([]);
  const traceFrom = useSharedValue(0);

  const handler = useEvent<any>((event: any) => {
    'worklet';
    if (!settleOn.value) return;
    const name: string = event.eventName;
    const note = (kind: number, value: number) => {
      if (!settleLog.value || trace.value.length > 1800) return;
      const at = frameAt.value - traceFrom.value;
      trace.modify((steps) => {
        'worklet';
        steps.push(kind, value, at);
        return steps;
      });
    };

    const loop = () => {
      if (looping.value) return;
      looping.value = true;
      const step = (now: number) => {
        const before = frameAt.value;
        frameAt.value = now;
        if (eventAt.value < 0) eventAt.value = now;
        if (phase.value === SETTLE) {
          // An offset placed in this frame is on screen in the next one.
          const ahead = before > 0 ? Math.min(34, Math.max(4, now - before)) : 8;
          const left = duration.value - (now + ahead - beganAt.value) / 1000;
          let y = restY.value - direction.value * settleDistance(left, settleSpeed.value, settlePower.value);
          let done = left <= 0;
          if (y <= 0) {
            y = 0;
            done = true;
          } else if (maxY.value > 0 && y >= maxY.value) {
            y = maxY.value;
            done = true;
          }
          placed.value = [y].concat(placed.value.slice(0, KEPT - 1));
          unreported.value += 1;
          scrollTo(scrollRef, 0, y, false);
          note(1, y);
          if (done) phase.value = IDLE;
          motion.value = done ? 0 : settleSpeed.value * Math.pow(Math.max(0, left), settlePower.value);
        } else if ((phase.value === GLIDE || phase.value === LEFT) && now - eventAt.value > GLIDE_SILENCE_MS) {
          phase.value = IDLE;
        } else if (phase.value === GLIDE || phase.value === LEFT) {
          // From the last two scroll events; none for a few frames = stopped.
          const span = (t0.value - t1.value) / 1000;
          motion.value = samples.value >= 2 && span > 0 && now - t0.value < 100 ? Math.abs(y0.value - y1.value) / span : 0;
        }
        if (phase.value === IDLE) motion.value = 0;
        if (phase.value === GLIDE || phase.value === SETTLE || phase.value === LEFT) {
          requestAnimationFrame(step);
        } else {
          looping.value = false;
          if (trace.value.length > 0) {
            runOnJS(logTrace)(trace.value);
            trace.value = [];
          }
          frameAt.value = 0;
        }
      };
      requestAnimationFrame(step);
    };

    if (name.endsWith('onScrollBeginDrag')) {
      if (phase.value === SETTLE) note(4, 0);
      phase.value = IDLE;
      return;
    }
    if (name.endsWith('onScrollEndDrag')) {
      phase.value = GLIDE;
      samples.value = 0;
      wasFast.value = false;
      eventAt.value = -1;
      loop();
      return;
    }
    if (name.endsWith('onMomentumScrollEnd')) {
      if (phase.value === SETTLE) note(5, 0);
      else phase.value = IDLE;
      return;
    }
    if (!name.endsWith('onScroll')) return;

    const y: number = event.contentOffset.y;
    maxY.value = event.contentSize.height - event.layoutMeasurement.height;

    if (phase.value === GLIDE || phase.value === LEFT) {
      const t = frameAt.value;
      if (t <= 0) return;
      eventAt.value = t;
      if (t === t0.value && samples.value > 0) {
        y0.value = y;
        return;
      }
      y2.value = y1.value;
      t2.value = t1.value;
      y1.value = y0.value;
      t1.value = t0.value;
      y0.value = y;
      t0.value = t;
      samples.value += 1;
      // A fling left to the system is only sampled, for its speed.
      if (phase.value === LEFT) return;
      if (samples.value < 3) return;
      const newer = (t0.value - t1.value) / 1000;
      const older = (t1.value - t2.value) / 1000;
      if (newer <= 0 || older <= 0 || newer + older > 0.12) return;
      const speedNew = (y0.value - y1.value) / newer;
      const speedOld = (y1.value - y2.value) / older;
      const speed = (y0.value - y2.value) / (newer + older);
      const fast = Math.abs(speed);
      const limit = settleSpeed.value;
      if (fast > limit) {
        wasFast.value = true;
        return;
      }
      if (fast < MIN_SPEED) return;
      // Two steady readings in one direction: a height correction above the
      // viewport moves the offset too, and reads as a speed that is not real.
      if (speedNew * speedOld <= 0) return;
      if (Math.abs(speedNew - speedOld) > Math.max(0.25 * fast, 130)) return;
      // A fling that began faster is taken as it crosses the line, not later.
      if (wasFast.value && fast < 0.8 * limit) {
        phase.value = LEFT;
        return;
      }
      const seconds = settleTime(fast, limit, settlePower.value);
      const distance = settleDistance(seconds, limit, settlePower.value);
      const sign = speed > 0 ? 1 : -1;
      const rest = y + sign * distance;
      // Ending at an edge: the system's own edge effect finishes it.
      if (rest <= 0 || rest >= maxY.value) {
        phase.value = LEFT;
        return;
      }
      restY.value = rest;
      direction.value = sign;
      beganAt.value = t;
      duration.value = seconds;
      placed.value = [];
      unreported.value = 0;
      confirmed.value = false;
      lastWasOurs.value = false;
      phase.value = SETTLE;
      if (settleLog.value) {
        runOnJS(logSettle)(speed, seconds, distance);
        trace.value = [];
        traceFrom.value = t;
        note(6, y2.value);
        note(6, y1.value);
        note(0, y);
      }
      return;
    }

    if (phase.value === SETTLE) {
      const kept = placed.value;
      for (let i = 0; i < kept.length; i++) {
        if (Math.abs(y - kept[i]) <= SAME_OFFSET) {
          confirmed.value = true;
          lastWasOurs.value = true;
          unreported.value = i;
          note(2, y);
          return;
        }
      }
      note(3, y);
      // Until the first placed offset comes back, the system is still moving it.
      if (!confirmed.value || kept.length === 0) return;
      // Not one of ours: the content moved under the offset. Measure the move
      // from the offset that was due to be reported next. Only right after one
      // of ours, so a run of strangers can never feed on itself.
      if (!lastWasOurs.value) return;
      lastWasOurs.value = false;
      const due = Math.min(kept.length - 1, Math.max(0, unreported.value - 1));
      const moved = y - kept[due];
      unreported.value = due;
      if (Math.abs(moved) > JUMP) {
        phase.value = IDLE;
        return;
      }
      restY.value += moved;
    }
  }, EVENTS) as unknown as { workletEventHandler?: { registerForEvents(tag: number): void; unregisterFromEvents(tag: number): void } };

  const active = FLING_SETTLE_PLATFORM && tune.on;

  // The list's scroll view can arrive after the first render (a skeleton
  // stands in for the list while it loads), so look on every render.
  useEffect(() => {
    if (!active) return;
    const handle = listRef.current as ScrollHandle;
    const node = handle?.getNativeScrollRef?.() ?? handle;
    if (!node || node === attached.current) return;
    try {
      scrollRef(node as never);
      attached.current = node;
    } catch {
      /* not a scroll view yet */
    }
  });

  useEffect(() => {
    if (!active) return;
    const events = handler.workletEventHandler;
    const observe = (scrollRef as unknown as { observe?: (fn: (tag: number | null) => (() => void) | void) => () => void }).observe;
    if (!events || !observe) return;
    return observe((tag) => {
      if (!tag) return;
      events.registerForEvents(tag);
      return () => events.unregisterFromEvents(tag);
    });
  }, [active, handler, scrollRef]);

  useEffect(() => {
    if (!active) phase.value = IDLE;
  }, [active, phase]);

  // Reading a shared value from a touch responder waits for the UI thread.
  // Native flings need neither that round trip nor a manual cancellation.
  const cancel = useCallback(() => {
    if (active && phase.value === SETTLE) {
      noteFeedStopped(motion.value);
      phase.value = IDLE;
    }
  }, [active, phase, motion]);
  // Lets a heart tap tell a feed that is still moving from one that has
  // slowed to a stop (libs/scrollActivity feedTooFastToTap).
  useEffect(() => {
    if (!active) return;
    return registerFeedSpeedProbe(() => motion.value);
  }, [active, motion]);
  const isSettling = useCallback(() => active && phase.value === SETTLE, [active, phase]);

  return useMemo(
    () => ({ active, rate: FLING_SETTLE_PLATFORM ? tune.rate : undefined, cancel, isSettling }),
    [active, tune.rate, cancel, isSettling],
  );
}
