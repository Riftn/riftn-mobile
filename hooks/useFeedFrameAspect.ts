import { useEffect, useReducer, useRef } from 'react';
import { isFeedScrolling, subscribeFeedScrollStart, subscribeFeedSettled } from '../libs/scrollActivity';

const displayed = new Map<string, number>();
function remember(key: string, ratio: number) {
  if (displayed.has(key)) return;
  displayed.set(key, ratio);
  if (displayed.size > 1000) displayed.delete(displayed.keys().next().value!);
}

/** Share the first visible frame between a recycled poster and its player. */
export function useFeedFrameAspect(key: string, candidate: number, visible: boolean, enabled = true, measured?: number | null, holdReplay = false): number {
  const valid = Number.isFinite(candidate) && candidate > 0 ? candidate : 1;
  const pin = enabled && holdReplay;
  const initial = pin && measured != null && Number.isFinite(measured) && measured > 0
    ? measured : displayed.get(key) ?? valid;
  const frame = useRef({ key, ratio: initial });
  if (frame.current.key !== key) frame.current = { key, ratio: initial };
  // Recording metadata can land just after momentum ends. Keep the inline
  // box that moved under the finger until this cell is recycled. The player
  // fits inside it, and the next mount can use the recording's known size.
  const locked = useRef<{ key: string; ratio: number } | null>(null);
  if (!pin || locked.current?.key !== key) locked.current = null;
  if (pin && !locked.current && isFeedScrolling()) locked.current = { ...frame.current };
  const [, update] = useReducer(value => value + 1, 0);
  const held = displayed.get(key) ?? frame.current.ratio;
  const pending = enabled && !locked.current && measured != null && Number.isFinite(measured) && measured > 0
    && measured !== held && isFeedScrolling();
  useEffect(() => {
    if (!pending) return;
    // A stop may have arrived between render and effect installation.
    if (!isFeedScrolling()) { update(); return; }
    const off = subscribeFeedSettled(() => {
      off();
      if (frame.current.key === key) update();
    });
    return off;
  }, [key, pending, measured]);
  useEffect(() => {
    if (!enabled || (!pin && displayed.has(key))) return;
    return subscribeFeedScrollStart(() => {
      if (frame.current.key !== key) return;
      if (pin && !locked.current) locked.current = { ...frame.current };
      remember(key, frame.current.ratio);
    });
  }, [key, enabled, pin]);
  if (!enabled) return valid;
  if (locked.current) return locked.current.ratio;
  // A placeholder is not a measured video frame. Correct it when dimensions
  // arrive, after a fling settles, and share that shape with recycled rows.
  if (measured != null && Number.isFinite(measured) && measured > 0 && !isFeedScrolling()) {
    frame.current.ratio = measured;
    if (displayed.get(key) !== measured) {
      displayed.delete(key);
      remember(key, measured);
    }
  }
  if (!displayed.has(key)) {
    // Playback viewability starts at 50%, after a card has already entered.
    // A moving feed must hold the frame even before that playback threshold.
    if (!isFeedScrolling()) frame.current.ratio = valid;
    if (visible || isFeedScrolling()) remember(key, frame.current.ratio);
  }
  return displayed.get(key) ?? frame.current.ratio;
}
