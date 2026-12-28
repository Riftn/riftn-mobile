import type React from "react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Platform, StatusBar, View, useWindowDimensions, type KeyboardEvent } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { initialSafeAreaMetrics } from "../libs/initialSafeAreaMetrics";
import { keyboardComposerLift, keyboardTopFromEvent } from "../libs/keyboard-composer";
import { SheetTopContext } from "../libs/sheet-top";

type ComposerKeyboardOptions = {
  /** Space left between the composer and the top of the keys. */
  gap?: number;
  /** Offset the caller applies while the keyboard is down (e.g. a tab bar). */
  restingOffset?: number;
  /** Off for surfaces whose parent already sits above the keyboard. */
  enabled?: boolean;
};

/*
 * Android reports no event when the window settles after the keyboard opens
 * (a late resize, the nav bar changing height, the keys finishing their
 * slide), so measure again a few times after the first one.
 */
const SETTLE_MS = [120, 350, 700, 1000];
const KEEP_MEASURING_MS = 400;

/**
 * Composers that lift themselves. KeyboardPanView leaves fields inside these
 * alone: moving the screen as well would fight the composer's own lift.
 */
export const selfLiftingComposers = new Set<React.RefObject<View | null>>();

/**
 * True inside a `statusBarTranslucent` Modal. That window starts at the top of
 * the screen, so measureInWindow is already in screen space; adding the status
 * bar again lifted the reply box a status bar (34dp on a Galaxy S24+) clear of
 * the keys, leaving a band of the page showing between them.
 */
export const ScreenSpaceWindowContext = createContext(false);

export { SheetTopContext };

/**
 * Mark a composer whose screen lifts it some other way (the post page's
 * keyboard lift, the Shorts split) so KeyboardPanView leaves it alone.
 *
 * iOS only. There the pan and the screen's own lift both answer the same
 * keyboardWillShow, the pan measured the box before the lift landed, threw
 * the whole screen up a keyboard's height and dropped it back a beat later.
 * iOS sends that event again whenever the keyboard's frame changes while
 * typing (the suggestion strip coming and going), so a reply box bobbed up
 * and down as you typed. Android keeps the pan as its safety net, unless
 * `everywhere` says the screen follows the keys there too.
 */
export function useSelfLiftingComposer(ref: React.RefObject<View | null>, enabled: boolean = true, everywhere: boolean = false) {
  useEffect(() => {
    if (!enabled || (!everywhere && Platform.OS !== "ios")) return;
    selfLiftingComposers.add(ref);
    return () => { selfLiftingComposers.delete(ref); };
  }, [ref, enabled, everywhere]);
}

/**
 * Measure the composer itself and lift it until its bottom sits on the
 * keyboard. Deriving the lift from the keyboard height and the safe-area
 * insets depends on the device: whether the window resizes, how tall the
 * nav bar is while typing, and which window the composer lives in all
 * differ, and each mismatch left the box under the keys on some phones.
 * Comparing the composer's real position with the keyboard's top works the
 * same everywhere.
 */
export function useComposerKeyboard(viewportHeight: number = 0, options: ComposerKeyboardOptions = {}) {
  const { gap = 8, restingOffset = 0, enabled = true } = options;
  const ref = useRef<View>(null);
  const [state, setState] = useState({ visible: false, lift: 0 });
  const applied = useRef(restingOffset);
  const keyboardTop = useRef<number | null>(null);
  const fallback = useRef(0);
  const measurement = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const settings = useRef({ gap, restingOffset });
  settings.current = { gap, restingOffset };
  const { width, height } = useWindowDimensions();
  useEffect(() => {
    if (!enabled) return;
    selfLiftingComposers.add(ref);
    return () => { selfLiftingComposers.delete(ref); };
  }, [enabled]);
  const insets = useContext(SafeAreaInsetsContext);
  const screenSpace = useRef(false);
  screenSpace.current = useContext(ScreenSpaceWindowContext);
  const sheetTopValue = useContext(SheetTopContext);
  const sheetTop = useRef(0);
  sheetTop.current = Platform.OS === "ios" ? sheetTopValue : 0;
  const navBar = useRef(0);
  // The provider's inset can read 0 on some screens while the real nav bar is
  // there; the launch-time inset is the nav bar's own height, so never use less.
  navBar.current = Math.max(insets?.bottom ?? 0, initialSafeAreaMetrics.insets.bottom ?? 0);
  const statusBar = useRef(0);
  statusBar.current = (StatusBar?.currentHeight ?? 0) || (insets?.top ?? 0) || (initialSafeAreaMetrics.insets.top ?? 0);
  useLayoutEffect(() => {
    applied.current = state.visible ? state.lift : restingOffset;
  }, [state, restingOffset]);

  const measure = useCallback(() => {
    const top = keyboardTop.current;
    if (top == null) return;
    const request = ++measurement.current;
    const appliedLift = applied.current;
    const node = ref.current;
    const applyFallback = () => setState({ visible: true, lift: fallback.current });
    if (!node?.measureInWindow) {
      applyFallback();
      return;
    }
    node.measureInWindow((_x, y, _width, measuredHeight) => {
      if (request !== measurement.current || keyboardTop.current !== top) return;
      if (!measuredHeight) {
        applyFallback();
        return;
      }
      // Android's measureInWindow subtracts the visible display frame's top
      // (the status bar) while the keyboard's top is in screen coordinates,
      // so the box measured a status bar higher than it sat and stopped that
      // far under the keys (34dp on a Galaxy S24+). Bring it to screen space.
      // StatusBar.currentHeight can read 0 (the native constant is taken
      // before the window has insets), which left every composer a status bar
      // (36dp on a Galaxy S24+) under the keys. The safe-area top is the same
      // status bar, so fall back to it.
      // iOS: a composer in a modal sheet measures from the sheet's top.
      const windowTop = Platform.OS === "android"
        ? (screenSpace.current ? 0 : statusBar.current)
        : sheetTop.current;
      const next = keyboardComposerLift(y + windowTop + measuredHeight, appliedLift, top, settings.current.gap);
      setState((prev) =>
        prev.visible && Math.abs(next - prev.lift) < 1 ? prev : { visible: true, lift: next },
      );
    });
  }, []);

  const clearTimers = () => {
    timers.current.forEach((timer) => {
      clearTimeout(timer);
      clearInterval(timer);
    });
    timers.current = [];
  };

  useEffect(() => {
    if (!enabled) return;
    const readTop = (coords: KeyboardEvent["endCoordinates"]) =>
      keyboardTopFromEvent(coords, Platform.OS, Dimensions.get("screen")?.height ?? 0, navBar.current);
    const show = (event: Pick<KeyboardEvent, "endCoordinates">) => {
      keyboardTop.current = readTop(event.endCoordinates);
      // Only used when the composer cannot be measured.
      fallback.current = Math.max(event.endCoordinates.height ?? 0, 0);
      measure();
      clearTimers();
      timers.current = SETTLE_MS.map((ms) => setTimeout(measure, ms));
      // Samsung Keyboard changes height after it opens (its toolbar and
      // suggestion strip come and go as you type) and Android sends no event.
      // iOS sends frame changes, but metrics() still holds the last didShow.
      // Keep measuring the composer without restoring that older frame.
      const poll = setInterval(() => {
        const latest = Platform.OS !== "ios" && typeof Keyboard.metrics === "function" ? Keyboard.metrics() : undefined;
        if (latest && latest.height > 0 && keyboardTop.current != null) keyboardTop.current = readTop(latest);
        measure();
      }, KEEP_MEASURING_MS);
      timers.current.push(poll as unknown as ReturnType<typeof setTimeout>);
    };
    // The keys' final frame, once they have stopped moving.
    const settled = (event: KeyboardEvent) => {
      if (keyboardTop.current == null || !(event.endCoordinates?.height > 0)) return;
      keyboardTop.current = readTop(event.endCoordinates);
      fallback.current = event.endCoordinates.height;
      measure();
    };
    const hide = () => {
      keyboardTop.current = null;
      measurement.current++;
      clearTimers();
      applied.current = settings.current.restingOffset;
      setState({ visible: false, lift: 0 });
    };
    const shown = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", show);
    const hidden = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", hide);
    const frames = Platform.OS === "ios"
      ? [
          Keyboard.addListener("keyboardDidShow", settled),
          Keyboard.addListener("keyboardWillChangeFrame", settled),
          Keyboard.addListener("keyboardDidChangeFrame", settled),
        ]
      : [];
    // Focus can pass from search to the composer without another show event.
    const current = Keyboard.metrics?.();
    if (current && current.height > 0) {
      show({ endCoordinates: current });
      // On iOS the metrics survive until didHide, even if we missed willHide.
      if (Platform.OS === "ios") {
        const dismissal = Keyboard.addListener("keyboardDidHide", () => {
          dismissal.remove();
          if (keyboardTop.current != null) hide();
        });
        frames.push(dismissal);
      }
    }
    return () => {
      measurement.current++;
      clearTimers();
      shown.remove();
      hidden.remove();
      frames.forEach((sub) => sub.remove());
      keyboardTop.current = null;
      setState({ visible: false, lift: 0 });
    };
  }, [measure, enabled]);

  useEffect(() => { measure(); }, [width, height, viewportHeight, sheetTopValue, measure]);

  return { ref, lift: state.lift, isVisible: state.visible, onLayout: measure };
}
