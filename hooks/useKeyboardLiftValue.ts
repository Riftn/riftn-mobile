import { useEffect } from "react";
import { AppState, Keyboard, Platform, type KeyboardEvent } from "react-native";
import { Easing, KeyboardState, useAnimatedReaction, useAnimatedKeyboard, useDerivedValue, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";

/**
 * useKeyboardLift (hooks/useKeyboardLayout.ts) as a shared value, for a
 * bottom bar that has to ride up with the keys.
 *
 * As React state, every keyboard event re-rendered the whole screen and the
 * bar jumped to its new place in one frame while the keys were still
 * sliding. Here nothing re-renders: the value eases to the keyboard's height
 * on the UI thread, on the same curve and about the same time as the keys.
 *
 * Android follows the keys frame by frame (Reanimated reads the IME insets
 * while they animate). RN's keyboardDidShow only arrives as the keys finish
 * (~250ms after they start on a Galaxy S24+), so a bar driven by it sat
 * under the rising keys and then popped up. With edge-to-edge the inset is
 * measured from the screen's bottom, so the nav bar under the screen's own
 * bottom edge comes off.
 */
const ANDROID_KEYS = { duration: 220, easing: Easing.bezier(0.2, 0, 0, 1) };
/** Longer than the keys take to leave, for an inset that was left behind. */
const KEYS_GONE_MS = 320;

function useAndroidLift(bottomInset: number): SharedValue<number> {
  const keyboard = useAnimatedKeyboard();
  // 1 while the keys count, 0 once they are gone.
  const counts = useSharedValue(Keyboard.isVisible() ? 1 : 0);

  // Android can leave a nonzero animated inset behind after dismissal, or drop
  // the keys without moving the inset at all. Whatever is left then is eased
  // out: taken away at once, the bar hung in the air and fell in one frame.
  // Resume on the first opening frame, before keyboardDidShow reaches JS.
  useAnimatedReaction(
    () => keyboard.state.value,
    (state, previous) => {
      if (state === previous) return;
      if (state === KeyboardState.OPENING) counts.value = 1;
      else if (state === KeyboardState.CLOSED && previous !== null) counts.value = withTiming(0, ANDROID_KEYS);
    },
  );

  useEffect(() => {
    // While the keys slide away the inset already leads the bar down.
    const leave = () => {
      const sliding = keyboard.state.value === KeyboardState.CLOSING;
      counts.value = sliding ? withDelay(KEYS_GONE_MS, withTiming(0, ANDROID_KEYS)) : withTiming(0, ANDROID_KEYS);
    };
    const show = Keyboard.addListener("keyboardDidShow", () => {
      if (keyboard.state.value !== KeyboardState.CLOSED) counts.value = 1;
    });
    const hide = Keyboard.addListener("keyboardDidHide", leave);
    const resume = AppState.addEventListener("change", state => {
      if (state === "active") counts.value = Keyboard.isVisible() ? 1 : 0;
    });
    counts.value = Keyboard.isVisible() ? 1 : 0;
    return () => { show.remove(); hide.remove(); resume.remove(); };
  }, [counts, keyboard]);

  return useDerivedValue(() => Math.max(0, keyboard.height.value - bottomInset) * counts.value, [bottomInset, counts, keyboard]);
}

export const useKeyboardLiftValue = Platform.OS === "android" ? useAndroidLift : useEventLift;

function useEventLift(bottomInset: number): SharedValue<number> {
  const lift = useSharedValue(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const rise = (target: number, duration?: number) => {
      lift.value = ios
        ? withTiming(target, { duration: duration || 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77) })
        : withTiming(target, ANDROID_KEYS);
    };
    const onShow = (e: KeyboardEvent) => {
      const h = e.endCoordinates?.height ?? 0;
      rise(ios ? Math.max(h - bottomInset, 0) : h, e.duration);
    };
    const onHide = (e?: KeyboardEvent) => rise(0, e?.duration);
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", onShow);
    // iPhone: the keys can start rising before this screen is listening (a
    // field that takes the cursor as the page opens), and change height
    // without a new "will show". Where they ended up always arrives here.
    const settled = ios ? Keyboard.addListener("keyboardDidShow", onShow) : null;
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", onHide);
    if (Keyboard.isVisible()) {
      const m = Keyboard.metrics();
      if (m) lift.value = ios ? Math.max(m.height - bottomInset, 0) : m.height;
    }
    return () => { show.remove(); settled?.remove(); hide.remove(); };
  }, [bottomInset, lift]);
  return lift;
}
