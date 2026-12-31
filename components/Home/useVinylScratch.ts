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

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";
import { dropScratch, readyScratch, scratchBy, stopScratch } from "../../libs/vinyl-scratch-sound";
import { vinylDisc } from "./visualizer-extra";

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
  playing,
  volumeRef,
  onStart,
  onPreview,
  onSeek,
}: {
  enabled: boolean;
  durationRef: { current: number };
  progressRef: { current: number };
  /** The scratch sounds while the song plays, at the song's volume. */
  playing: boolean;
  volumeRef: { current: number };
  onStart: () => void;
  onPreview: (ratio: number) => void;
  onSeek: (ratio: number) => void;
}) => {
  const scratch = useRef<VinylScratchState>({ held: false, turn: 0 });
  // Where the record is drawn, worked out here so the touch handlers can read it.
  const box = useSharedValue({ cx: 0, cy: 0, r: 0 });
  const origin = useSharedValue({ x: 0, y: 0, decided: false });
  const ratioRef = useRef(0);
  const lastSeek = useRef(0);

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const audible = enabled && playing;
  useEffect(() => {
    if (!audible) return;
    void readyScratch();
    return dropScratch;
  }, [audible]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    box.value = width && height ? vinylDisc(width, height) : { cx: 0, cy: 0, r: 0 };
  }, [box]);

  const begin = useCallback(() => {
    scratch.current.held = true;
    ratioRef.current = progressRef.current;
    onStart();
  }, [onStart, progressRef]);

  const turnBy = useCallback((delta: number) => {
    scratch.current.turn += delta;
    if (playingRef.current) scratchBy(delta, volumeRef.current);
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
  }, [durationRef, volumeRef, onPreview, onSeek]);

  const end = useCallback((success: boolean) => {
    if (!scratch.current.held) return;
    scratch.current.held = false;
    stopScratch();
    if (success) onSeek(ratioRef.current);
  }, [onSeek]);

  const gesture = useMemo(() => {
    const last = { a: 0 };
    return Gesture.Pan().enabled(enabled).maxPointers(1)
      .manualActivation(true)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event, manager) => {
        const p = event.allTouches[0];
        const { cx, cy, r } = box.value;
        if (!p || event.numberOfTouches !== 1 || !r) { manager.fail(); return; }
        if (Math.hypot(p.x - cx, p.y - cy) > r) { manager.fail(); return; }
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
        const { cx, cy } = box.value;
        last.a = Math.atan2(e.y - cy, e.x - cx);
        runOnJS(begin)();
      })
      .onUpdate((e) => {
        const { cx, cy } = box.value;
        const a = Math.atan2(e.y - cy, e.x - cx);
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
