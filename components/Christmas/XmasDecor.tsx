/**
 * Christmas decorations (libs/christmasDecor), First snow: snow resting on the
 * bars, posts, Moments and pictures, a warm strand of lights under the bars, a
 * few flakes in Home's header and a snowy Home icon. Web draws the same set
 * (src/components/app/christmas/XmasDecor.tsx, XmasSnow.tsx).
 *
 * Overlays never take room or taps: each one is absolutely placed over the box
 * it decorates, with pointerEvents off. Their host must not clip, because the
 * snow sits above its top edge and the lights hang below its bottom one.
 * Colours are hsla() so System Light's tone pass (libs/jsx/tone.js) leaves
 * them alone; one-colour themes draw the lights in the icon colour.
 */
import React, { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { christmasDecorShown } from "../../libs/christmasDecor";
import { useNewYear } from "../NewYear/useNewYear";
import { snowShape } from "../../libs/snowShape";
import { snowDots } from "../../theme/winterSky";

/** Whether to draw the decorations now: switched on, and before 7 January. */
export function useChristmasDecor(): boolean {
  const on = christmasDecorShown(useAppPrefs().christmasDecor);
  // The fireworks take its place.
  return !useNewYear() && on;
}

/** Themes whose posts and Moments carry snow. The others have drawn frames or stay plain. */
const PAGE_SNOW_THEMES = new Set(["system", "glass", "cosmic", "hazy", "swarms", "lavalamp", "winter", "island", "hacker", "horror"]);

/** Whether posts and Moments carry snow now, in this theme. */
export function useXmasPageSnow(): boolean {
  const { theme } = useAppTheme();
  return useChristmasDecor() && PAGE_SNOW_THEMES.has(theme);
}

const DARK_SNOW = {
  body: ["hsla(0, 0%, 100%, 1)", "hsla(212, 62%, 96%, 1)", "hsla(214, 41%, 83%, 1)", "hsla(214, 31%, 68%, 1)"],
  under: "hsla(216, 32%, 60%, 0.35)", shadow: "hsla(0, 0%, 0%, 0.24)", line: "none",
} as const;
// On white the snow needs an outline and a bluer underside to show.
const LIGHT_SNOW = {
  body: ["hsla(0, 0%, 100%, 1)", "hsla(213, 69%, 97%, 1)", "hsla(214, 41%, 81%, 1)", "hsla(214, 34%, 63%, 1)"],
  under: "hsla(215, 33%, 49%, 0.4)", shadow: "hsla(215, 43%, 36%, 0.18)", line: "hsla(215, 35%, 54%, 0.55)",
} as const;
const BODY_STOPS = ["0", "0.45", "0.8", "1"] as const;

/** Snow along the top of its host. `radius` is the host's own corner radius. */
export const XmasSnowCap = memo(function XmasSnowCap({ radius, depth = radius >= 22 ? 5 : radius >= 14 ? 8.5 : 5.6 }: {
  radius: number;
  depth?: number;
}) {
  const { isLight } = useAppTheme();
  const [width, setWidth] = useState(0);
  const tone = isLight ? LIGHT_SNOW : DARK_SNOW;
  const fill = `xmas-snow-${Math.round(depth * 10)}`;
  const snow = useMemo(
    () => (width > radius * 2 ? snowShape(width, radius, depth, radius >= 22 ? 44 : radius >= 14 ? 12 : 31) : null),
    [width, radius, depth],
  );
  return (
    <View
      pointerEvents="none"
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={[styles.cap, { top: -(snow?.above ?? 0), height: snow?.height ?? 0 }]}
    >
      {snow ? (
        <Svg width={width} height={snow.height}>
          <Defs>
            <LinearGradient id={fill} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={snow.above - depth * 1.15} y2={snow.above + depth * 0.55}>
              {BODY_STOPS.map((offset, i) => <Stop key={offset} offset={offset} stopColor={tone.body[i]} />)}
            </LinearGradient>
          </Defs>
          <Path d={snow.body} fill={tone.shadow} transform={`translate(0 ${depth * 0.3})`} />
          <Path d={snow.body} fill={tone.shadow} transform={`translate(0 ${depth * 0.15})`} />
          <Path d={snow.body} fill={`url(#${fill})`} stroke={tone.line} strokeWidth={0.5} />
          <Path d={snow.under} fill={tone.under} />
        </Svg>
      ) : null}
    </View>
  );
});

/** The same snow, small, on a profile picture. Put it in a box the picture's size. */
export function XmasFaceSnow() {
  return <XmasSnowCap radius={7} depth={3.4} />;
}

const MONO_THEMES = new Set(["minimal", "scroller", "hacker", "war"]);
const BULB_GAP = 20;
const STRAND_HEIGHT = 40;
/** The wire stops short of the bar's corners; the glow may run past it. */
const WIRE_INSET = 12;
/** The wire's place in the strand, laid on the host's bottom edge. */
const WIRE_Y = 16.5;
const LAYERS = [0, 1, 2] as const;

const Bulbs = memo(function Bulbs({ xs, width, fill, glow }: { xs: number[]; width: number; fill: string; glow?: string }) {
  return (
    <Svg width={width} height={STRAND_HEIGHT}>
      {glow ? (
        <Defs>
          <RadialGradient id="xmas-glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.8} />
            <Stop offset="0.4" stopColor={glow} stopOpacity={0.28} />
            <Stop offset="1" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
      ) : null}
      {xs.map((x) => (
        <G key={x} transform={`translate(${x} 0)`}>
          {glow ? <Circle cx={0} cy={22} r={17} fill="url(#xmas-glow)" /> : null}
          <Rect x={-1.6} y={16} width={3.2} height={3} rx={0.8} fill="hsla(99, 18%, 18%, 1)" />
          <Path d="M-1.8 18.8C-3.4 21.6 -1.7 25 0 26.4C1.7 25 3.4 21.6 1.8 18.8Z" fill={fill} />
          {glow ? <Ellipse cx={0} cy={21.6} rx={1.3} ry={2} fill="hsla(46, 100%, 96%, 1)" /> : null}
        </G>
      ))}
    </Svg>
  );
});

/** One bulb in three, glowing down and up again on its own beat. */
function GlowLayer({ clock, layer, children }: { clock: SharedValue<number>; layer: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({
    opacity: 0.675 + 0.325 * Math.cos((clock.value + layer / 3) * Math.PI * 2),
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

function XmasStrand({ width, ink }: { width: number; ink: string }) {
  const { theme, isLight } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const clock = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    clock.value = withRepeat(withTiming(1, { duration: 4800, easing: Easing.linear }), -1);
    return () => cancelAnimation(clock);
  }, [clock, reducedMotion]);

  const bulbs = useMemo(() => {
    const wire = width - WIRE_INSET * 2;
    const count = Math.max(3, Math.floor(wire / BULB_GAP));
    const gap = wire / count;
    return Array.from({ length: count }, (_, i) => WIRE_INSET + gap * (i + 0.5));
  }, [width]);
  const layers = useMemo(() => LAYERS.map((layer) => bulbs.filter((_, i) => i % 3 === layer)), [bulbs]);
  const mono = MONO_THEMES.has(theme);
  const wire = mono ? ink : "hsla(99, 17%, 24%, 1)";

  return (
    <View style={[styles.strand, { width }]}>
      <View style={[styles.wire, { backgroundColor: wire, opacity: mono || isLight ? 0.45 : 1 }]} />
      <Bulbs xs={bulbs} width={width} fill={mono ? ink : "hsla(31, 68%, 53%, 1)"} />
      {LAYERS.map((layer) => (
        <GlowLayer key={layer} clock={clock} layer={layer}>
          <Bulbs xs={layers[layer]} width={width} fill={mono ? ink : "hsla(40, 100%, 80%, 1)"} glow={mono ? ink : "hsla(33, 100%, 64%, 1)"} />
        </GlowLayer>
      ))}
    </View>
  );
}

/**
 * Snow on top of a bar and lights under it. It fills its parent, so give it a
 * box the bar's size that does not clip.
 */
export const XmasPillDecor = memo(function XmasPillDecor({ radius, ink }: { radius: number; ink: string }) {
  const [width, setWidth] = useState(0);
  return (
    <View pointerEvents="none" onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={StyleSheet.absoluteFill}>
      {width > 84 ? <XmasStrand width={width} ink={ink} /> : null}
      <XmasSnowCap radius={radius} />
    </View>
  );
});

/** A little snow falling behind a header. Fills its parent and stays inside it. */
export const XmasFlakes = memo(function XmasFlakes() {
  const { isLight } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const fall = useSharedValue(0);
  const { width, height } = size;
  useEffect(() => {
    if (reducedMotion || !height) return;
    fall.value = 0;
    fall.value = withRepeat(withTiming(1, { duration: height * 60, easing: Easing.linear }), -1);
    return () => cancelAnimation(fall);
  }, [fall, height, reducedMotion]);
  const dots = useMemo(
    () => (width && height ? snowDots(width, height, Math.max(18, Math.round((width * height) / 1100)), 411, 1.5) : ""),
    [width, height],
  );
  // Two copies, one above the other, so the loop has no seam.
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (fall.value - 1) * height }] }), [height]);
  return (
    <View
      pointerEvents="none"
      onLayout={(e) => {
        const next = { width: Math.round(e.nativeEvent.layout.width), height: Math.round(e.nativeEvent.layout.height) };
        setSize((old) => (old.width === next.width && old.height === next.height ? old : next));
      }}
      style={[StyleSheet.absoluteFill, styles.clip]}
    >
      {dots ? (
        <Animated.View style={style}>
          <Svg width={width} height={height * 2}>
            {[0, height].map((y) => (
              <Path key={y} d={dots} transform={`translate(0 ${y})`} fill={isLight ? "hsla(215, 37%, 68%, 1)" : "hsla(0, 0%, 100%, 1)"} opacity={0.6} />
            ))}
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
});

/** Snowy Home: the Home cut icon with snow along its roof, in the icon's colour. */
export function XmasHomeIcon({ size = 24, color, strokeWidth = 2 }: { size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Path d="M4.9 13.4L16 4.9L27.1 13.4V24Q27.1 27.1 24 27.1H20V18.8H12V27.1H8Q4.9 27.1 4.9 24Z" fill="none" fillRule="evenodd" stroke={color} strokeWidth={strokeWidth * 1.3} strokeLinejoin="round" />
      <Path d="M3.4 11.5L16 1.9L28.6 11.5Q29.2 13.6 27.4 13.6L24.6 11.5Q24.4 14.4 22.6 13.4Q21.6 12.6 21.2 10.4L16 6.5L10.8 10.4Q10 13.2 8.6 12.9Q7.6 12.6 7.6 11.2L4.6 13.6Q2.8 13.6 3.4 11.5Z" fill={color} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  cap: { position: "absolute", left: 0, right: 0 },
  clip: { overflow: "hidden" },
  strand: { position: "absolute", left: 0, bottom: WIRE_Y - STRAND_HEIGHT, height: STRAND_HEIGHT },
  wire: { position: "absolute", left: WIRE_INSET, right: WIRE_INSET, top: WIRE_Y - 0.5, height: 1 },
});
