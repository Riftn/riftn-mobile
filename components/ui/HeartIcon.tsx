import React, { memo, useEffect, useRef } from "react";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { glowIcon } from "./glow";
import { isLightTone } from "../../theme/colors";

/** Same round heart as the website (HeartIcon.tsx there). */
export const HEART_PATH =
  "M12 20.6c-.3 0-.6-.1-.8-.3C7.4 17 3 13.4 3 8.9 3 6.1 5.1 4 7.8 4c1.7 0 3.2.9 4.2 2.3C13 4.9 14.5 4 16.2 4 18.9 4 21 6.1 21 8.9c0 4.5-4.4 8.1-8.2 11.4-.2.2-.5.3-.8.3Z";
const LIKED = "#FF2D55";

/**
 * The heart on a post, Short or comment. Not liked: a round outline in the
 * given colour. Liked: flat red with a hairline light edge inside and a soft
 * red glow behind (lighter on light themes). Liking grows the fill from 60%
 * over 280ms while the outline fades; unliking shrinks it to 85% and fades it
 * in 180ms. Only a change animates.
 */
export const HeartIcon = memo(function HeartIcon({ liked = false, size = 20, color }: { liked?: boolean; size?: number; color: string }) {
  const reduce = useReducedMotion();
  const fill = useSharedValue(liked ? 1 : 0);
  const scale = useSharedValue(liked ? 1 : 0.85);
  const was = useRef(liked);

  useEffect(() => {
    if (was.current === liked) return;
    was.current = liked;
    if (reduce) {
      fill.value = liked ? 1 : 0;
      scale.value = liked ? 1 : 0.85;
      return;
    }
    if (liked) {
      scale.value = 0.6;
      fill.value = 0;
      scale.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
      fill.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
    } else {
      scale.value = withTiming(0.85, { duration: 180, easing: Easing.in(Easing.quad) });
      fill.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) });
    }
  }, [liked, reduce, fill, scale]);

  const lineStyle = useAnimatedStyle(() => ({ opacity: 1 - fill.value }));
  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.value, transform: [{ scale: scale.value }] }));
  const glow = glowIcon(LIKED, Math.max(3, Math.round(size / 5)), isLightTone() ? 0.28 : 0.55);

  return (
    <View style={{ width: size, height: size, overflow: "visible" }}>
      <Animated.View style={[{ position: "absolute", top: 0, left: 0 }, lineStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d={HEART_PATH} fill="none" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
        </Svg>
      </Animated.View>
      <Animated.View style={[{ position: "absolute", top: 0, left: 0 }, glow, fillStyle]}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d={HEART_PATH} fill={LIKED} />
          {/* A faint pink-white, not pure white: System Light's colour pass turns
              greys to ink, and this edge must stay light on the red. */}
          <G transform="translate(12 12.3) scale(0.92) translate(-12 -12.3)">
            <Path d={HEART_PATH} fill="none" stroke="#FFE6EC" strokeOpacity={0.22} strokeWidth={0.5} />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
});

export default HeartIcon;
