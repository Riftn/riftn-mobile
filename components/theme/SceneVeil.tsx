import { useEffect, useSyncExternalStore } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MOTION } from "../../theme/motion";

/** How far the scenery is turned down behind a page that writes straight on it. */
export const SCENE_SHADE = "rgba(0,0,0,0.35)";

let pages = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  pages += by;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const isVeiled = () => pages > 0;

/**
 * Turns the scenery down while the calling page is on screen, for a page that
 * writes straight on it. The page cannot lay the shade itself: it stands
 * between the clock and the home line, and the iPhone cuts off what reaches
 * out of it, so the shade ended in a line across the picture at both ends.
 */
export function useSceneVeil(on: boolean) {
  useEffect(() => {
    if (!on) return;
    change(1);
    return () => change(-1);
  }, [on]);
}

/** The shade itself, over the whole window, right above the scenery. */
export function SceneVeil() {
  const veiled = useSyncExternalStore(subscribe, isVeiled);
  const shown = useSharedValue(veiled ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(veiled ? 1 : 0, { duration: veiled ? MOTION.open : MOTION.close });
  }, [veiled, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents="none" testID="scene-veil" style={[StyleSheet.absoluteFill, { backgroundColor: SCENE_SHADE }, style]} />;
}
