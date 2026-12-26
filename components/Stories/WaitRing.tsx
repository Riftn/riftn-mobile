import React, { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

/** How strong each twelfth of the waiting ring is, from its tail to its front. */
const WAIT_TAIL = [0.08, 0.17, 0.26, 0.36, 0.46, 0.57, 0.68, 0.8, 0.9];

/** Still loading: a ring that keeps going round, its tail fading out behind it.
    `index` sets each tile a little behind the one before. */
export function WaitRing({ size, width, color, index = 0 }: { size: number; width: number; color: string; index?: number }) {
  const still = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    turn.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [still, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${360 * turn.value - 27 * index}deg` }] }));
  const middle = size / 2;
  const radius = (size - width) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <Animated.View style={[{ width: size, height: size }, style]} pointerEvents="none">
      <Svg width={size} height={size}>
        <Circle cx={middle} cy={middle} r={radius} fill="none" stroke={color} strokeOpacity={0.12} strokeWidth={width} />
        {WAIT_TAIL.map((opacity, at) => (
          <Circle key={at} cx={middle} cy={middle} r={radius} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={width}
            strokeDasharray={[length / 12, length]} strokeDashoffset={-(length * at) / 12} />
        ))}
      </Svg>
    </Animated.View>
  );
}
