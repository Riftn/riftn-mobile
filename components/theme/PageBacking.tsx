import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { LIGHT_PAGE_FILL } from "../../theme/colors";

/** How long the live wallpaper takes to come up behind a page that has arrived. */
export const BACKING_CLEAR_MS = 160;

/** The solid colour of a page in the current theme. */
export function usePageFill(): string {
  const { pageColors, isLight } = useAppTheme();
  return isLight ? LIGHT_PAGE_FILL : pageColors.background;
}

/**
 * On a canvas theme a page is see-through, so the live wallpaper shows behind
 * it. While it moves over another page that page showed through too: two
 * headers, two sets of words. This is a solid fill in the page's own colour,
 * drawn behind its content for as long as another page is under it. When that
 * page is out of the way it clears to the wallpaper.
 *
 * Going solid again is part of the same render, never an animation: a frame
 * late is a frame with both pages showing.
 */
export default function PageBacking({ solid }: { solid: boolean }) {
  const { skin, isLight } = useAppTheme();
  const fill = usePageFill();
  if (solid) return <View testID="page-backing" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />;
  // Every other theme's pages are solid themselves.
  return skin && !isLight ? <ClearingFill fill={fill} /> : null;
}

function ClearingFill({ fill }: { fill: string }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const clear = Animated.timing(opacity, { toValue: 0, duration: BACKING_CLEAR_MS, easing: Easing.out(Easing.quad), useNativeDriver: true });
    clear.start();
    return () => clear.stop();
  }, [opacity]);
  return <Animated.View testID="page-backing-clearing" pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill, opacity }]} />;
}
