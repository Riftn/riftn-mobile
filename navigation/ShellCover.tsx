import React, { useLayoutEffect, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * A page's opening shell, dissolved away once `fading`. Runs on the same clock
 * as UnderShell. The same copy stands there from the tap until it has gone:
 * drawn anew over the finished page, it left a frame with nothing but the
 * wallpaper in between. `over` a page, touches go to the page.
 */
export default function ShellCover({ over = true, fading, duration, children }: { over?: boolean; fading: boolean; duration: number; children: ReactNode }) {
  const shown = useSharedValue(1);
  useLayoutEffect(() => {
    // Back to its shell half-way through the dissolve (another profile in the same sheet): solid again.
    shown.value = fading ? withTiming(0, { duration, easing: Easing.inOut(Easing.quad) }) : 1;
  }, [fading, duration, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents={over ? "none" : "auto"} style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}
