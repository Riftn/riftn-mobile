import React, { useLayoutEffect, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/** A page's opening shell, kept over the page and dissolved away once `fading`. Runs on the same clock as UnderShell. */
export default function ShellCover({ fading, duration, children }: { fading: boolean; duration: number; children: ReactNode }) {
  const shown = useSharedValue(1);
  useLayoutEffect(() => {
    if (fading) shown.value = withTiming(0, { duration, easing: Easing.inOut(Easing.quad) });
  }, [fading, duration, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}
