import React, { useEffect } from "react";
import { Keyboard, Platform, useWindowDimensions } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MOTION } from "../../theme/motion";

const RIDE = { duration: MOTION.close, easing: Easing.out(Easing.cubic) };

/**
 * The room a hand-made drawer keeps for Android's keyboard: put it last inside
 * the panel, so the drawer itself carries on behind the keys.
 *
 * KeyboardAvoidingView left the drawer a navigation bar's height above them
 * with the page showing in between, slid its top under the clock, and did both
 * in one jump well after the keys were up. The iPhone keeps
 * KeyboardAvoidingView's padding.
 *
 * The keyboard's height counts from above the navigation bar, and a drawer
 * already pads itself by that much. `bare` is for a page or a pop-up that
 * does not.
 */
export default function KeyboardSpace({ bare = false }: { bare?: boolean }) {
  return Platform.OS === "android" ? <Room bare={bare} /> : null;
}

function Room({ bare }: { bare: boolean }) {
  const keys = useKeyboardSpace(bare);
  const style = useAnimatedStyle(() => ({ height: keys.value }));
  return <Animated.View pointerEvents="none" style={[{ flexShrink: 0 }, style]} />;
}

/** How much room the keys take right now, eased. Always 0 on the iPhone. */
export function useKeyboardSpace(bare = false): SharedValue<number> {
  const { bottom } = useSafeAreaInsets();
  const extra = bare ? bottom : 0;
  const android = Platform.OS === "android";
  const keys = useSharedValue(android && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) + extra : 0);
  useEffect(() => {
    if (!android) return;
    const show = Keyboard.addListener("keyboardDidShow", event => {
      keys.value = withTiming(Math.max(0, event.endCoordinates.height) + extra, RIDE);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => { keys.value = withTiming(0, RIDE); });
    return () => { show.remove(); hide.remove(); };
  }, [android, extra, keys]);
  return keys;
}

/** The height of a drawer that has one of its own: it grows by the room the keys take, up to the clock. */
export function useKeyedHeight(base: number, side: "height" | "maxHeight" = "height") {
  const { top } = useSafeAreaInsets();
  const most = Math.max(base, useWindowDimensions().height - top - 8);
  const keys = useKeyboardSpace();
  return useAnimatedStyle(() => ({ [side]: Math.min(most, base + keys.value) }), [base, most, side]);
}
