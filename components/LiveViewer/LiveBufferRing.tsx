/**
 * Buffering mark for live video: the Riftn mark inside a glass disc. The
 * mark's stem lifts out, runs round the ring and drops back in. Same drawing
 * and timing as the web player's ring.
 */
import React, { memo, useEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeOut, ReduceMotion, useAnimatedProps,
  useReducedMotion, useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Line, Path } from "react-native-svg";
import IosGlassPill from "../ui/IosGlassPill";
import { useAppTheme } from "../../context/ThemeContext";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { ARC_LENGTH, LIFT_TO, LOOP_MS, RING_LENGTH, RING_PATH, TAIL_TO, arcOffset, stemLift } from "../../libs/liveBufferRingLoop";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedLine = Animated.createAnimatedComponent(Line);

const CUPS = "M9.62 24.16C9.54 24.14 9.15 24.01 8.75 23.88C7.94 23.62 7.37 23.41 7.03 23.25C5.61 22.58 4.55 21.85 3.53 20.82C2.73 20.02 2.23 19.38 1.65 18.41C1.18 17.63 0.7 16.51 0.44 15.58C0.23 14.81 0.12 14.26 0.04 13.45C0 13.08 -0 12.35 0.01 6.53L0.01 0.01L1.21 0.01C2.4 0.01 2.41 0.01 2.61 0.08C3.4 0.32 3.94 0.87 4.18 1.68L4.25 1.88L4.26 7.43C4.28 10.82 4.29 13.07 4.31 13.2C4.42 14.08 4.71 15.02 5.12 15.84C5.32 16.24 5.47 16.46 5.76 16.86C6.52 17.89 7.36 18.6 8.56 19.23C8.83 19.37 8.96 19.46 9.15 19.64C9.42 19.88 9.67 20.26 9.78 20.62C9.89 20.94 9.9 21.04 9.9 22.64L9.9 24.2L9.83 24.21C9.79 24.21 9.7 24.19 9.62 24.16ZM14.08 24.19C14.07 24.19 14.06 23.48 14.06 22.63C14.06 21.22 14.07 21.06 14.11 20.84C14.21 20.38 14.43 19.99 14.75 19.68C14.96 19.48 15.13 19.37 15.48 19.18C16.77 18.5 17.73 17.62 18.5 16.41C19.13 15.41 19.48 14.4 19.63 13.15C19.68 12.74 19.68 12.49 19.68 7.36C19.68 2.18 19.69 2 19.74 1.79C19.8 1.52 19.86 1.38 19.96 1.2C20.28 0.62 20.79 0.22 21.41 0.06C21.66 0 21.69 0 22.79 0C23.62 0 23.92 0.01 23.94 0.03C23.98 0.07 23.99 12.22 23.95 12.91C23.86 14.31 23.58 15.6 23.07 16.87C22.76 17.66 22.08 18.85 21.56 19.52C21.12 20.1 20.94 20.3 20.39 20.84C19.52 21.71 18.64 22.36 17.61 22.9C17.45 22.98 17.28 23.07 17.23 23.1C16.8 23.33 16.37 23.49 15.15 23.9C14.21 24.21 14.12 24.23 14.08 24.19Z";
const ENTER = FadeIn.duration(260);
const EXIT = FadeOut.duration(200);

interface Props {
  /** Disc size. 64 on the player, 52 on a feed card. */
  size?: number;
}

const LiveBufferRing: React.FC<Props> = ({ size = 64 }) => {
  const { colors, isLight } = useAppTheme();
  // The disc sits on video, so a light theme's ink accent would vanish on it.
  const accent = isLight ? "#FFFFFF" : colors.accent;
  const reduced = useReducedMotion();
  const loop = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(loop);
    loop.value = 0;
    if (!reduced) {
      loop.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1);
    }
    return () => cancelAnimation(loop);
  }, [loop, reduced]);

  const arc = useAnimatedProps(() => ({
    strokeDashoffset: arcOffset(loop.value),
    strokeOpacity: loop.value > LIFT_TO - 0.01 && loop.value < TAIL_TO ? 1 : 0,
  }));
  const glow = useAnimatedProps(() => ({
    strokeDashoffset: arcOffset(loop.value),
    strokeOpacity: loop.value > LIFT_TO - 0.01 && loop.value < TAIL_TO ? 0.2 : 0,
  }));
  const stem = useAnimatedProps(() => {
    const lift = stemLift(loop.value);
    return {
      y1: 22.5 - 11.5 * lift,
      y2: 37 - 24.3 * lift,
      strokeOpacity: loop.value > LIFT_TO && loop.value < TAIL_TO ? 0 : 1,
    };
  });

  const radius = size / 2;
  return (
    <KeepDarkScope>
      <Animated.View
        entering={ENTER}
        exiting={EXIT}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="live-buffer-ring"
        style={{ width: size, height: size, borderRadius: radius }}
      >
        {Platform.OS === "ios"
          ? <IosGlassPill tint="rgba(255,255,255,0.06)" borderRadius={radius} />
          : <View style={[StyleSheet.absoluteFill, styles.androidDisc, { borderRadius: radius }]} />}
        {/* In its own layer, so the drawing always sits above the disc material. */}
        <View style={StyleSheet.absoluteFill}>
          <Svg width={size} height={size} viewBox="0 0 72 72">
            <Circle cx={36} cy={36} r={25} fill="none" stroke="#FFFFFF" strokeOpacity={reduced ? 0.5 : 0.14} strokeWidth={3} />
            {!reduced && (
              <>
                <AnimatedPath d={RING_PATH} fill="none" stroke={accent} strokeWidth={7} strokeLinecap="round"
                  strokeDasharray={[ARC_LENGTH, RING_LENGTH]} animatedProps={glow} />
                <AnimatedPath d={RING_PATH} fill="none" stroke={accent} strokeWidth={3} strokeLinecap="round"
                  strokeDasharray={[ARC_LENGTH, RING_LENGTH]} animatedProps={arc} />
              </>
            )}
            <Path d={CUPS} fill="#FFFFFF" transform="translate(25 29) scale(0.9167)" />
            <AnimatedLine x1={36} x2={36} y1={22.5} y2={37} stroke={accent} strokeWidth={3.6} strokeLinecap="round" animatedProps={stem} />
          </Svg>
        </View>
      </Animated.View>
    </KeepDarkScope>
  );
};

const styles = StyleSheet.create({
  // Android has no live blur over a video surface, so the disc is smoked glass:
  // a thin dark wash with the same bright rim as the iPhone material.
  androidDisc: {
    backgroundColor: "rgba(22,22,26,0.46)",
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: "rgba(255,255,255,0.22)",
    borderTopColor: "rgba(255,255,255,0.4)",
  },
});

export default memo(LiveBufferRing);
