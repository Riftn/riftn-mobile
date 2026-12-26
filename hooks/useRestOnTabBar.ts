import { Platform } from "react-native";
import { Easing, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTabBarHide } from "../context/TabBarHideContext";
import { useAppTheme } from "../context/ThemeContext";
import { tabBarDraggedAway } from "../libs/tab-bar-presence";
import { restDrop } from "../navigation/tabBarLayout";
import { useAppPrefs } from "./useAppPrefs";

const EASE = Easing.bezier(0.25, 1, 0.5, 1);

/**
 * For a box that rests on the bottom bar (the comment box on a post): it comes
 * down with the bar when the bar goes away. It used to stay where the bar had
 * been, floating over the comments with an empty gap under it.
 *
 * `onHome` is a page drawn inside Home, where Scroller keeps its dock and the
 * iPhone's folding bar leaves a button behind: those stay under the box. On
 * Android Home runs under the system buttons, and the box stays above them.
 */
export function useRestOnTabBar(bottomInset: number, { onHome, lifted }: { onHome: boolean; lifted: boolean }) {
  const hide = useTabBarHide();
  const { theme } = useAppTheme();
  const { navShrink } = useAppPrefs();
  const insets = useSafeAreaInsets();
  const room = Math.max(0, bottomInset - (onHome && Platform.OS === "android" ? insets.bottom : 0));
  const stays = onHome && (theme === "scroller" || (Platform.OS === "ios" && navShrink));
  const scrolled = useSharedValue(0);
  const dragged = useSharedValue(tabBarDraggedAway.value);
  useAnimatedReaction(
    () => (!stays && (hide?.value ?? 0) < -55 ? 1 : 0),
    (next, previous) => { if (next !== previous) scrolled.value = withTiming(next, { duration: 350, easing: EASE }); },
    [hide, stays],
  );
  useAnimatedReaction(
    () => tabBarDraggedAway.value,
    (next, previous) => { if (next !== previous) dragged.value = withTiming(next, { duration: 300, easing: EASE }); },
  );
  return useAnimatedStyle(
    () => ({ transform: [{ translateY: lifted ? 0 : restDrop(room, scrolled.value, dragged.value) }] }),
    [lifted, room],
  );
}
