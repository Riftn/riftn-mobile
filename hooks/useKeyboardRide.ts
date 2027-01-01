import { useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { Dimensions, Keyboard, Platform, StatusBar, type KeyboardEvent, type LayoutChangeEvent, type View } from "react-native";
import { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { initialSafeAreaMetrics } from "../libs/initialSafeAreaMetrics";
import { MOTION } from "../theme/motion";
import { keyboardTopFromEvent } from "../libs/keyboard-composer";
import { useKeyboardLiftValue } from "./useKeyboardLiftValue";
import { selfLiftingComposers } from "./useComposerKeyboard";

/**
 * Last correction between the keys' own height and where the composer really
 * had to go, per place, kept for the session so the next open is right from
 * frame one.
 */
const savedFix = new Map<string, number>();
const MAX_FIX = 96;

/** Android: this long after the keys are up, a lift still at zero never saw them. */
const UNSEEN_MS = 160;
const CATCH_UP = { duration: 180, easing: Easing.bezier(0.2, 0, 0, 1) };

/**
 * A bottom composer that rides the keyboard frame by frame, on the UI thread.
 *
 * useComposerKeyboard measures the box and sets React state once the keys have
 * finished opening (keyboardDidShow on Android), so the box and anything under
 * it jumped a whole keyboard in one frame after the keys were already up.
 * Here the lift follows the keys as they move (useKeyboardLiftValue), and the
 * composer is still measured once the keys settle: any gap or overlap left
 * (a nav bar the insets got wrong, a screen that ends somewhere else) is eased
 * out and remembered for the next open.
 *
 * Put `ref` on the composer and drive its translateY with `-lift.value`.
 * `place` names a composer that rests `resting` above the window's lower edge
 * (over the tab bar), which differs from the next one's.
 */
export function useKeyboardRide(place: string = "page", resting: number = 0): { ref: React.RefObject<View | null>; lift: SharedValue<number> } {
  const ref = useRef<View>(null);
  const insets = useContext(SafeAreaInsetsContext);
  // Same floor as useComposerKeyboard: the provider's inset can read 0.
  const navBar = Math.max(insets?.bottom ?? 0, initialSafeAreaMetrics.insets.bottom ?? 0);
  const bottomInset = Platform.OS === "android" ? navBar : insets?.bottom ?? 0;
  const raw = useKeyboardLiftValue(bottomInset);
  const frame = useRef<KeyboardEvent["endCoordinates"] | null>(null);
  const fix = useSharedValue(savedFix.get(place) ?? -resting);
  // Inside a Modal the keys belong to its own window, and the insets read here
  // never move. The lift then follows the "did show" event instead.
  const unseen = useSharedValue(0);
  const lift = useDerivedValue(() => {
    const keys = raw.value > 0 ? raw.value : unseen.value;
    if (keys <= 0) return 0;
    // Bring the correction in with the keys so a closed keyboard is exactly 0.
    return Math.max(0, keys + fix.value * Math.min(1, keys / 160));
  });

  useEffect(() => {
    selfLiftingComposers.add(ref);
    return () => { selfLiftingComposers.delete(ref); };
  }, []);

  const nav = useRef(navBar);
  nav.current = navBar;
  const statusBar = useRef(0);
  statusBar.current = (StatusBar?.currentHeight ?? 0) || (insets?.top ?? 0) || (initialSafeAreaMetrics.insets.top ?? 0);

  const check = useCallback(() => {
    const metrics = Platform.OS === "ios" ? frame.current : Keyboard.metrics?.();
    const node = ref.current;
    if (!metrics || !node?.measureInWindow) return;
    const top = keyboardTopFromEvent(metrics, Platform.OS, Dimensions.get("screen")?.height ?? 0, nav.current);
    node.measureInWindow((_x, y, _w, h) => {
      if (!h || !Keyboard.isVisible() || (Platform.OS === "ios" && frame.current !== metrics)) return;
      // Android's window coordinates start under the status bar; the keys' are screen coordinates.
      const windowTop = Platform.OS === "android" ? statusBar.current : 0;
      const overlap = y + windowTop + h - top;
      if (Math.abs(overlap) < 1) return;
      const next = Math.max(-MAX_FIX, Math.min(MAX_FIX, fix.value + overlap));
      savedFix.set(place, next);
      fix.value = withTiming(next, { duration: 140 });
    });
  }, [fix, place]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    // Android sends keyboardDidShow as the keys START to rise, not when they
    // land. Measuring 80ms later caught the composer mid-ride, read it as
    // "still under the keys" and pushed it the whole correction too high;
    // the next check pulled it back down. That overshoot and snap back was
    // the jitter on every tap into Public Chat. Measure only once the ride
    // has stopped moving, and once more for keyboards that resize late.
    const settle = () => {
      timers.forEach(clearTimeout);
      timers.length = 0;
      let last = Number.NaN;
      let polls = 0;
      const poll = () => {
        if (raw.value > 0) unseen.value = 0;
        const now = lift.value;
        if (now > 0 && Math.abs(now - last) < 0.5) {
          check();
          timers.push(setTimeout(check, 400));
          return;
        }
        last = now;
        if (++polls < 24) timers.push(setTimeout(poll, 50));
      };
      timers.push(setTimeout(poll, 50));
    };
    const syncVisibleKeyboard = (height: number) => {
      settle();
      if (Platform.OS === "android") timers.push(setTimeout(() => {
        if (raw.value <= 0 && Keyboard.isVisible()) unseen.value = withTiming(Math.max(0, height), CATCH_UP);
      }, UNSEEN_MS));
    };
    const show = Keyboard.addListener("keyboardDidShow", event => {
      if (Platform.OS === "ios") frame.current = event.endCoordinates;
      syncVisibleKeyboard(event.endCoordinates.height);
    });
    const hide = Platform.OS === "android"
      ? Keyboard.addListener("keyboardDidHide", () => {
          timers.forEach(clearTimeout);
          timers.length = 0;
          unseen.value = withTiming(0, CATCH_UP);
        })
      : null;
    // A chat can mount after the previous screen already raised the keyboard.
    // In a new window the animated inset may still be zero with no new show event.
    if (Platform.OS === "android" && Keyboard.isVisible() && raw.value <= 0) {
      const height = Keyboard.metrics?.()?.height;
      if (height) syncVisibleKeyboard(height);
    }
    // iOS can resize the suggestion strip without another show. The delayed
    // measurements must use that new frame too, even if metrics() is stale.
    const resize = ({ endCoordinates, duration }: KeyboardEvent) => {
      if (!frame.current) return;
      frame.current = endCoordinates;
      const visible = Math.min(endCoordinates.height, Dimensions.get("screen").height - endCoordinates.screenY);
      const target = Math.max(0, visible - bottomInset);
      raw.value = duration > 0 ? withTiming(target, { duration }) : target;
    };
    if (Platform.OS === "ios") frame.current = Keyboard.metrics?.() ?? null;
    const ios = Platform.OS === "ios" ? [
      Keyboard.addListener("keyboardWillHide", () => { frame.current = null; }),
      Keyboard.addListener("keyboardWillChangeFrame", resize),
      Keyboard.addListener("keyboardDidChangeFrame", event => resize({ ...event, duration: 0 })),
    ] : [];
    return () => {
      show.remove();
      hide?.remove();
      ios.forEach(sub => sub.remove());
      timers.forEach(clearTimeout);
    };
  }, [bottomInset, check, lift, raw, unseen]);

  return { ref, lift };
}

/** Holds the composer up over a drawer that sits where the keys do. */
export type TrayLift = { raise: (height: number) => void; lower: () => void };

/** How long a new line takes to push the ones above it up while the keys are out. */
const LINE_MS = 120;

/**
 * A chat's lines and its composer on the keys, frame by frame.
 *
 * `composer` goes up with them. `lines` only once they have filled the empty
 * space under the last one, so a short chat keeps its first line under the
 * header: hand that space's `onLayout` to `onSpace` (for an inverted list, a
 * header that grows into it), or its height to `setSpace`. Clip the lines where they pass under the bar.
 */
export function useChatRide(place?: string) {
  const { ref, lift } = useKeyboardRide(place);
  const space = useSharedValue(0);
  // A drawer in the keys' place (see useComposerTray): the higher of the two wins.
  const drawer = useSharedValue(0);
  const rise = useDerivedValue(() => Math.max(lift.value, drawer.value));
  const tray = useMemo<TrayLift>(() => ({
    raise: (height) => { drawer.value = lift.value >= height ? height : withTiming(height, { duration: MOTION.open, easing: CATCH_UP.easing }); },
    lower: () => { if (drawer.value > 0) drawer.value = withTiming(0, { duration: MOTION.close, easing: CATCH_UP.easing }); },
  }), [drawer, lift]);
  const setSpace = useCallback((height: number) => {
    const next = Math.max(0, height);
    space.value = rise.value > 0 ? withTiming(next, { duration: LINE_MS }) : next;
  }, [rise, space]);
  const onSpace = useCallback((e: LayoutChangeEvent) => setSpace(e.nativeEvent.layout.height), [setSpace]);
  const composer = useAnimatedStyle(() => ({ transform: [{ translateY: -rise.value }] }));
  const lines = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, rise.value - space.value) }] }));
  return { ref, rise, tray, onSpace, setSpace, composer, lines };
}
