/**
 * Text that opens in place ("see more") grows and shrinks to its new height
 * instead of jumping there, and what sits below moves with it.
 *
 *   const glide = useTextGlide(setOpen, [postKey]);
 *   <TextGlide glide={glide}>{text}</TextGlide>
 *   <Text onPress={() => glide.toggle(!open)}>see more</Text>
 *
 * The height is plain list state rather than a Reanimated style: in a FlashList
 * every step then lays out the rows below in the same frame. A native-side
 * height runs ahead of the list, and the card slides over the next one.
 */
import React, { useCallback, useEffect, useRef, type DependencyList } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useLayoutState } from "../../hooks/useCellState";
import { MOTION } from "../../theme/motion";

/** How long to wait for the opened text's size before letting go. */
const MEASURE_WAIT = 150;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

export interface TextGlideControl {
  toggle: (open: boolean) => void;
  height: number | null;
  onLayout: (event: LayoutChangeEvent) => void;
}

/** `deps`: a reused list cell showing another post drops any glide under way. */
export function useTextGlide(setOpen: (open: boolean) => void, deps: DependencyList): TextGlideControl {
  const reduced = useReducedMotion();
  // null: the text takes its own height, as if none of this were here.
  const [height, setHeight] = useLayoutState<number | null>(null);
  const now = useRef<number | null>(null);
  const natural = useRef(0);
  const closed = useRef(0);
  const awaiting = useRef(false);
  const frame = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: number | null) => {
    now.current = next;
    setHeight(next);
  }, [setHeight]);

  const stop = useCallback(() => {
    awaiting.current = false;
    if (frame.current != null) cancelAnimationFrame(frame.current);
    if (timer.current) clearTimeout(timer.current);
    frame.current = null;
    timer.current = null;
  }, []);

  const run = useCallback((from: number, to: number, duration: number, done: () => void) => {
    const start = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      if (t >= 1) {
        frame.current = null;
        done();
        return;
      }
      show(from + (to - from) * easeOut(t));
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [show]);

  const toggle = useCallback((open: boolean) => {
    stop();
    const from = now.current ?? natural.current;
    if (reduced || !from) {
      show(null);
      setOpen(open);
      return;
    }
    if (open) {
      if (now.current == null) closed.current = natural.current;
      awaiting.current = true;
      show(from);
      setOpen(true);
      timer.current = setTimeout(() => { stop(); show(null); }, MEASURE_WAIT);
      return;
    }
    // The full text stays until the space is small again, so it never goes blank.
    run(from, closed.current || from, MOTION.close, () => {
      setOpen(false);
      show(null);
    });
  }, [reduced, run, setOpen, show, stop]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    natural.current = event.nativeEvent.layout.height;
    if (!awaiting.current) return;
    stop();
    run(now.current ?? closed.current, natural.current, MOTION.open, () => show(null));
  }, [run, show, stop]);

  useEffect(() => () => {
    stop();
    if (now.current != null) show(null);
    closed.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller's deps say when the text is another one
  }, deps);

  return { toggle, height, onLayout };
}

export function TextGlide({ glide, children }: { glide: TextGlideControl; children: React.ReactNode }) {
  const moving = glide.height != null;
  return (
    <View style={moving ? { height: glide.height as number, overflow: "hidden" } : undefined}>
      {/* Out of flow while it moves, so the text keeps its real height to measure. */}
      <View collapsable={false} onLayout={glide.onLayout} style={moving ? { position: "absolute", top: 0, left: 0, right: 0 } : undefined}>
        {children}
      </View>
    </View>
  );
}
