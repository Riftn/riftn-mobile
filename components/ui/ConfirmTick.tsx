import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, interpolate, useAnimatedProps, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { G, Line, Path } from "react-native-svg";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedLine = Animated.createAnimatedComponent(Line);

/** The picture reaches past the tick, so the sparks have room to fly. */
const REACH = 48 / 15;
const TICK = 14.6;
const SPARK = 13;
const SPARKS = [22, 67, 112, 157, 202, 247, 292, 337];
const DURATION = 660;
const ease = Easing.bezierFn(0.25, 0.8, 0.25, 1);

/**
 * The tick on a button that has been said yes to. `cheer` counts the reader's
 * own taps: each one draws the tick and throws a few sparks, while 0 (they said
 * so on an earlier visit) just shows it. A vote takes a side, so it passes
 * `sparks={false}` and only draws. Same as web's ConfirmTick.
 */
export function ConfirmTick({ cheer = 0, sparks = true, color = "hsla(0,0%,100%,1)", size = 15 }: { cheer?: number; sparks?: boolean; color?: string; size?: number }) {
  const still = useReducedMotion() || cheer === 0;
  return <Drawing key={cheer} still={still} sparks={sparks} color={color} size={size} />;
}

function Drawing({ still, sparks, color, size }: { still: boolean; sparks: boolean; color: string; size: number }) {
  const time = useSharedValue(still ? DURATION : 0);
  useEffect(() => {
    if (!still) time.value = withTiming(DURATION, { duration: DURATION, easing: Easing.linear });
  }, [still, time]);
  const tick = useAnimatedProps(() => {
    "worklet";
    const done = ease(Math.min(1, Math.max(0, (time.value - 80) / 280)));
    return { strokeDashoffset: interpolate(done, [0, 1], [TICK + 3, 0]) };
  });
  const reach = size * REACH;
  return (
    <View style={[styles.box, { width: size, height: size }]} pointerEvents="none">
      <Svg width={reach} height={reach} viewBox="-17.6 -17.6 51.2 51.2" style={[styles.picture, { left: (size - reach) / 2, top: (size - reach) / 2 }]}>
        <AnimatedPath d="M3 8.6 6.4 12 13 4.6" fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={[TICK, TICK * 2]} animatedProps={tick} />
        {still || !sparks ? null : SPARKS.map((turn, i) => (
          <G key={turn} rotation={turn} originX={8} originY={8}>
            <Spark time={time} color={i % 2 ? color : "hsla(29,100%,56%,1)"} />
          </G>
        ))}
      </Svg>
    </View>
  );
}

function Spark({ time, color }: { time: SharedValue<number>; color: string }) {
  const flight = useAnimatedProps(() => {
    "worklet";
    const done = ease(Math.min(1, Math.max(0, (time.value - 140) / 520)));
    // Past both ends of its line, or the round cap leaves a dot behind.
    return { strokeDashoffset: interpolate(done, [0, 1], [0.4 * SPARK, -1.2 * SPARK]), strokeOpacity: done > 0 && done < 1 ? 1 : 0 };
  });
  return <AnimatedLine x1={8} y1={-1} x2={8} y2={-14} stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={[0.3 * SPARK, 2 * SPARK]} animatedProps={flight} />;
}

const styles = StyleSheet.create({
  box: { overflow: "visible" },
  picture: { position: "absolute" },
});
