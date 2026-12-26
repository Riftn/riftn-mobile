import React, { useLayoutEffect, useRef, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PROFILE_CLOSE_MS } from './ProfileSurface';

/** Gone before the profile's words can be read over it. */
const AWAY_MS = 60;
/**
 * On the way back the page comes in while the profile clears, and both are done
 * together. One run on one clock, with the short head start of the profile's
 * words inside the curve: a separate delay only begins counting the fade on the
 * frame after it ends, so on a busy phone the profile was gone and there was
 * nothing but wallpaper until the next frame.
 */
const HEAD_START = 0.2;
export function backCurve(t: number) {
  'worklet';
  const left = 1 - Math.max(0, (t - HEAD_START) / (1 - HEAD_START));
  return 1 - left * left;
}

/**
 * Android, canvas themes: the page a profile opens over fades out as the
 * profile comes in, and back in as it leaves. Both are see-through, so the
 * live wallpaper stays still behind them and only one set of words is ever
 * readable. The profile used to turn solid for its whole way in and out
 * instead: the wallpaper went dark and came back on every profile.
 */
export default function UnderProfile({ away, atOnce, children }: {
  /** A see-through profile is over the page. */
  away: boolean;
  /** Back in view in one step: the profile is solid and is being wiped off it. */
  atOnce: boolean;
  children: ReactNode;
}) {
  const shown = useSharedValue(1);
  const was = useRef(false);
  const atOnceRef = useRef(atOnce);
  atOnceRef.current = atOnce;
  useLayoutEffect(() => {
    if (was.current === away) return;
    was.current = away;
    if (away) shown.value = withTiming(0, { duration: AWAY_MS, easing: Easing.out(Easing.quad) });
    else if (atOnceRef.current) shown.value = 1;
    else shown.value = withTiming(1, { duration: PROFILE_CLOSE_MS, easing: backCurve });
  }, [away, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  // Faded as one picture. Android otherwise fades every layer by itself, and
  // the page under a sign in that opened from a profile showed through it.
  return <Animated.View needsOffscreenAlphaCompositing style={[styles.fill, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
