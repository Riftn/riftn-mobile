import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Rect } from "react-native-svg";
import { useAmbientMotion } from "../../hooks/useAmbientMotion";
import { optionalSkia } from "../../libs/skia";

const skia = optionalSkia(() => require("@shopify/react-native-skia") as typeof import("@shopify/react-native-skia"));
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const OUTSET = 3.5;
const STROKE = 1.5;
/** Profile headers: the ring touches the photo; half a point of overlap hides the seam. */
export const FLUSH_ORBIT = { outset: 1.5, stroke: 2 };
const BASE = "#e7354a";
// Match the web orbit's conic gradient, starting at the top of the avatar.
const COLORS = [BASE, BASE, "#ff4e61", "#ff9aa3", "#ff576a", BASE];
const STOPS = [0, 268 / 360, 301 / 360, 326 / 360, 339 / 360, 1];

/** Base ring, the sweep's gradient stops and the dash fallback's two strokes. */
export type OrbitPalette = { base: string; colors: string[]; trail: string; highlight: string };
const LIVE_PALETTE: OrbitPalette = { base: BASE, colors: COLORS, trail: "#ff576a", highlight: "#ff9aa3" };
/** A Moment up: the live ring's shape and spin, white with a silver streak. */
export const MOMENT_ORBIT_WHITE: OrbitPalette = {
  base: "#ffffff",
  colors: ["#ffffff", "#ffffff", "#c9ced6", "#8f959e", "#d7dbe1", "#ffffff"],
  trail: "#c9ced6",
  highlight: "#8f959e",
};
/** The same on light themes, where a white ring would vanish: ink with a silver streak. */
export const MOMENT_ORBIT_INK: OrbitPalette = {
  base: "#18181b",
  colors: ["#18181b", "#18181b", "#6b7079", "#c9ced6", "#4b5058", "#18181b"],
  trail: "#6b7079",
  highlight: "#c9ced6",
};
/** Close Friends Moments keep their green. */
export const MOMENT_ORBIT_GREEN: OrbitPalette = {
  base: "#22c55e",
  colors: ["#22c55e", "#22c55e", "#4ade80", "#bbf7d0", "#4ade80", "#22c55e"],
  trail: "#4ade80",
  highlight: "#bbf7d0",
};

/** Keep playback decoration animated on binaries without the Skia module. */
function DashOrbit({ box, corner, stroke, progress, palette }: { box: number; corner: number; stroke: number; progress: SharedValue<number>; palette: OrbitPalette }) {
  const side = box - stroke;
  const perimeter = 4 * (side - 2 * corner) + 2 * Math.PI * corner;
  const trail = useAnimatedProps(() => ({ strokeDashoffset: -progress.value * perimeter }));
  const highlight = useAnimatedProps(() => ({ strokeDashoffset: -(progress.value + 0.14) * perimeter }));
  const outline = {
    x: stroke / 2, y: stroke / 2, width: side, height: side,
    rx: corner, ry: corner, fill: "none", strokeWidth: stroke,
  };

  return (
    <Svg width={box} height={box}>
      <AnimatedRect {...outline} stroke={palette.trail} strokeLinecap="round"
        strokeDasharray={[perimeter * 0.22, perimeter * 0.78]} animatedProps={trail} />
      <AnimatedRect {...outline} stroke={palette.highlight} strokeLinecap="round"
        strokeDasharray={[perimeter * 0.08, perimeter * 0.92]} animatedProps={highlight} />
    </Svg>
  );
}

/** Draw the live outline at a fixed distance from the avatar's own corners. */
export function LiveAvatarOrbit({ size, radius, palette = LIVE_PALETTE, outset = OUTSET, stroke = STROKE }: {
  size: number;
  radius: number;
  palette?: OrbitPalette;
  /** Distance from the avatar edge to the ring's outer edge. */
  outset?: number;
  stroke?: number;
}) {
  const reduced = useReducedMotion();
  const running = useAmbientMotion(!reduced);
  const progress = useSharedValue(0);
  const box = size + 2 * outset;
  const outerRadius = radius + outset;
  const corner = outerRadius - stroke / 2;
  const center = { x: box / 2, y: box / 2 };
  const rotation = useDerivedValue(() => [
    { rotate: (progress.value * 2 - 0.5) * Math.PI },
  ]);

  useEffect(() => {
    if (!running) return;
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.linear }), -1);
    return () => cancelAnimation(progress);
  }, [progress, running]);

  return (
    <View pointerEvents="none" style={{ position: "absolute", top: -outset, left: -outset, width: box, height: box }}>
      {running && skia ? (
        <skia.Canvas style={StyleSheet.absoluteFill}>
          <skia.RoundedRect
            x={stroke / 2}
            y={stroke / 2}
            width={box - stroke}
            height={box - stroke}
            r={corner}
            style="stroke"
            strokeWidth={stroke}
          >
            <skia.SweepGradient c={center} origin={center} colors={palette.colors} positions={STOPS} transform={rotation} />
          </skia.RoundedRect>
        </skia.Canvas>
      ) : (
        <>
          <View style={[StyleSheet.absoluteFill, { borderRadius: outerRadius, borderWidth: stroke, borderColor: palette.base }]} />
          {running && <DashOrbit box={box} corner={corner} stroke={stroke} progress={progress} palette={palette} />}
        </>
      )}
    </View>
  );
}
