import React, { useLayoutEffect, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

/**
 * A page's opening shell, dissolved away once `fading`. Runs on the same clock
 * as UnderShell. The same copy stands there from the tap until it has gone:
 * drawn anew over the finished page, it left a frame with nothing but the
 * wallpaper in between. `over` a page, touches go to the page.
 *
 * `dropped`: gone at once, but only after the page has had a frame of its own.
 *
 * `onGone` comes from the UI thread. Taken away by a timer instead, a busy
 * phone removed the shell while the page's own rise had not begun yet, and the
 * bare wallpaper stood there for up to half a second.
 */
export default function ShellCover({ over = true, fading, dropped = false, duration, onGone, children }: {
  over?: boolean; fading: boolean; dropped?: boolean; duration: number; onGone?: () => void; children: ReactNode;
}) {
  const shown = useSharedValue(1);
  useLayoutEffect(() => {
    const done = (finished?: boolean) => {
      'worklet';
      if (finished && onGone) runOnJS(onGone)();
    };
    // Back to its shell half-way through the dissolve (another profile in the same sheet): solid again.
    shown.value = dropped ? withDelay(DROP_AFTER_MS, withTiming(0, { duration: 1 }, done))
      : fading ? withTiming(0, { duration, easing: Easing.inOut(Easing.quad) }, done) : 1;
  }, [fading, dropped, duration, onGone, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents={over ? "none" : "auto"} style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

/** Two frames: the page is let into view on the first. */
const DROP_AFTER_MS = 34;
