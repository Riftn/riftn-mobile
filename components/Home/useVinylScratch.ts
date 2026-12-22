/**
 * useVinylScratch
 * ===============
 * Finger scratching on the Vinyl audio style, like web's mouse scratching:
 * put a finger on the record and turn it, and the song moves one revolution
 * of a 33⅓ record (1.8 s) per turn, backwards too.
 *
 * It sits in front of the artwork's seek gesture (`Gesture.Exclusive`), so a
 * touch outside the disc, a tap, or a swipe that starts upright (scrolling the
 * feed) all behave exactly as before. Only a sideways start on the disc turns
 * into a scratch. The disc drawing reads `scratch.current` (held + turn) so
 * it follows the finger instead of spinning on its own.
 *
 * @module components/Home/useVinylScratch
 */

import { useCallback, useMemo, useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";

/** Same as useScrubGesture: sideways travel that claims the touch. */
const ACTIVATE_PX = 6;
const SECONDS_PER_TURN = 1.8;
const TAU = Math.PI * 2;
/** Live seeks while turning, at most this often. */
const SEEK_EVERY_MS = 120;

export interface VinylScratchState {
  held: boolean;
  /** Turn (radians) the drawing has not applied yet. */
  turn: number;
}

export const useVinylScratch = ({
  enabled,
  durationRef,
  progressRef,
  onStart,
  onPreview,
  onSeek,
}: {
  enabled: boolean;
  durationRef: { current: number };
  progressRef: { current: number };
  onStart: () => void;
  onPreview: (ratio: number) => void;
  onSeek: (ratio: number) => void;
}) => {
  const scratch = useRef<VinylScratchState>({ held: false, turn: 0 });
  const box = useSharedValue({ w: 0, h: 0 });
  const origin = useSharedValue({ x: 0, y: 0, decided: false });
  const ratioRef = useRef(0);
  const lastSeek = useRef(0);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    box.value = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  }, [box]);

  const begin = useCallback(() => {
    scratch.current.held = true;
    ratioRef.current = progressRef.current;
    onStart();
  }, [onStart, progressRef]);

  const turnBy = useCallback((delta: number) => {
    scratch.current.turn += delta;
    const total = durationRef.current;
    if (!(total > 0)) return;
    const next = Math.max(0, Math.min(1 - 0.05 / total, ratioRef.current + (delta / TAU) * SECONDS_PER_TURN / total));
    ratioRef.current = next;
    onPreview(next);
    const now = Date.now();
    if (now - lastSeek.current >= SEEK_EVERY_MS) {
      lastSeek.current = now;
      onSeek(next);
    }
  }, [durationRef, onPreview, onSeek]);

  const end = useCallback((success: boolean) => {
    if (!scratch.current.held) return;
    scratch.current.held = false;
    if (success) onSeek(ratioRef.current);
  }, [onSeek]);

  const gesture = useMemo(() => {
    const last = { a: 0 };
    return Gesture.Pan().enabled(enabled).maxPointers(1)
      .manualActivation(true)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        const p = event.allTouches[0];
        const { w, h } = box.value;
        if (!p || event.numberOfTouches !== 1 || !w || !h) { manager.fail(); return; }
        // The disc the Vinyl style draws (visualizer-extra), plus its rim.
        const r = Math.min(h * 0.37, w * 0.28) * 1.1;
        if (Math.hypot(p.x - w / 2, p.y - h / 2) > r) { manager.fail(); return; }
        origin.value = { x: p.absoluteX, y: p.absoluteY, decided: false };
      })
      .onTouchesMove((event, manager) => {
        const p = event.allTouches[0];
        const o = origin.value;
        if (!p || o.decided) return;
        const dx = Math.abs(p.absoluteX - o.x);
        const dy = Math.abs(p.absoluteY - o.y);
        if (dx > ACTIVATE_PX && dx > dy) {
          origin.value = { ...o, decided: true };
          manager.activate();
        } else if (dy > ACTIVATE_PX && dy >= dx) {
          origin.value = { ...o, decided: true };
          manager.fail();
        }
      })
      .onStart((e) => {
        const { w, h } = box.value;
        last.a = Math.atan2(e.y - h / 2, e.x - w / 2);
        runOnJS(begin)();
      })
      .onUpdate((e) => {
        const { w, h } = box.value;
        const a = Math.atan2(e.y - h / 2, e.x - w / 2);
        // Shortest way round, so crossing the 9 o'clock seam is a small step.
        let d = a - last.a;
        if (d > Math.PI) d -= TAU;
        else if (d < -Math.PI) d += TAU;
        last.a = a;
        if (d) runOnJS(turnBy)(d);
      })
      .onFinalize((_e, success) => {
        runOnJS(end)(success);
      });
  }, [enabled, box, origin, begin, turnBy, end]);

  return { gesture, onLayout, scratch };
};
