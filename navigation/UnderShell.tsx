import React, { useLayoutEffect, useRef, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useAppTheme } from '../context/ThemeContext';

/**
 * The page under its opening shell (ShellCover). On a canvas theme the shell is
 * see-through like the page itself, so the live wallpaper stays where it is
 * from the tap to the finished page. The page keeps out of sight until the
 * shell dissolves, and comes up while it does.
 *
 * Every other theme's shell is solid: the page is simply there behind it.
 *
 * The value lives on the UI thread. With a native-driven Animated.Value React
 * still believed the page was at 0 when the shell went, put that back, and a
 * finished profile blinked off for a third of a second.
 */
export default function UnderShell({ covered, fading, duration, children }: {
  covered: boolean;
  fading: boolean;
  duration: number;
  children: ReactNode;
}) {
  const { skin, isLight } = useAppTheme();
  const seeThrough = !!skin && !isLight;
  const hidden = seeThrough && covered && !fading;
  const rising = seeThrough && covered && fading;
  const shown = useSharedValue(hidden ? 0 : 1);
  const onItsWay = useRef(!hidden);
  useLayoutEffect(() => {
    if (hidden) { onItsWay.current = false; shown.value = 0; return; }
    // Already in view, or rising: a busy phone can drop the shell before the
    // rise has run, and the page finishes it instead of jumping to the end.
    if (onItsWay.current) return;
    onItsWay.current = true;
    // Dropped without a dissolve (reduced motion, the cap): in view at once.
    shown.value = rising ? withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }) : 1;
  }, [hidden, rising, duration, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
