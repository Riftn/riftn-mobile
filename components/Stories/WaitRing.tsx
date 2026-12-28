import React, { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { isSquaring, squareFrame } from "./squareFrame";

const AnimatedPath = Animated.createAnimatedComponent(Path);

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
  if (isSquaring()) return <SquareWait size={size} width={width} color={color} index={index} turn={turn} />;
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

/** The same wait on the themes that square every corner: a line that runs round the frame. */
function SquareWait({ size, width, color, index, turn }: { size: number; width: number; color: string; index: number; turn: SharedValue<number> }) {
  const length = 4 * (size - width);
  const line = useAnimatedProps(() => ({ strokeDashoffset: length * (0.075 * index - turn.value) }));
  return (
    <Svg width={size} height={size} pointerEvents="none">
      <Path d={squareFrame(size, width)} fill="none" stroke={color} strokeOpacity={0.12} strokeWidth={width} />
      <AnimatedPath d={squareFrame(size, width)} fill="none" stroke={color} strokeOpacity={0.7} strokeWidth={width} strokeDasharray={[length / 4, (3 * length) / 4]} animatedProps={line} />
    </Svg>
  );
}
