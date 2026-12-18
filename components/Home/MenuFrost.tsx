import React, { createContext, memo, useEffect, useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import type { AppThemeName } from "../../theme/colors";

/**
 * The menu sheet's frost-over material on canvas themes, matching web's
 * MenuFrost: the sheet opens clear and, as it slides up, the glass ramps from
 * clear to frosted over ~1.7 s with the theme's own material drawn in code
 * (Winter ice crystals, Hazy fog, Osaka steam and droplets, Jungle mist and
 * dew; every other canvas theme a plain frost in its accent colour).
 *
 * The drawing is static SVG built once per size; only view opacities and a
 * slow fog drift animate, on the UI thread. Mounted only while the sheet is
 * open, so nothing runs while it is closed.
 */

export type FrostKind = "winter" | "hazy" | "osaka" | "jungle" | "plain";
type RGB = readonly [number, number, number];

/** Fill colour for borderless menu controls; null when the sheet has no frost. */
export const MenuFrostAccent = createContext<{ idle: string; active: string } | null>(null);

export function frostKind(theme: AppThemeName, hasSkin: boolean): FrostKind | null {
  if (!hasSkin) return null;
  return theme === "hazy" || theme === "osaka" || theme === "jungle" ? theme : "plain";
}

const ACCENT: Record<Exclude<FrostKind, "plain">, [RGB, RGB]> = {
  winter: [[170, 205, 240], [225, 240, 255]],
  hazy: [[163, 145, 252], [243, 155, 255]],
  osaka: [[255, 111, 177], [127, 227, 224]],
  jungle: [[120, 210, 140], [200, 240, 170]],
};
const TINT: Record<FrostKind, RGB | null> = {
  winter: [14, 22, 34],
  hazy: [24, 14, 40],
  osaka: [22, 10, 28],
  jungle: [8, 22, 14],
  plain: null,
};

const rgb = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;
const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] * k + b[i] * (1 - k))) as unknown as RGB;

export function frostControlFills(kind: FrostKind, accent: RGB) {
  const a = kind === "plain" ? accent : ACCENT[kind][1];
  return { idle: "rgba(255,255,255,0.055)", active: `rgba(${a[0]},${a[1]},${a[2]},0.16)` };
}

const RAMP_MS = 1700;
const DELAY_MS = 150;
const ANDROID = Platform.OS === "android";
const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

function rng(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

interface Drawing {
  /** Crystal strokes by branch depth: trunks first, finest last. */
  crystals: string[];
  grain: string;
  drops: { x: number; y: number; r: number }[];
  blobs: { x: number; y: number; r: number; k: number }[];
  leaves: { x: number; y: number; s: number; a: number }[];
}

// Built once per theme and size, and ahead of the first open (prewarmMenuFrost):
// building it in the render of the open held the slide on Winter.
const drawings = new Map<string, Drawing>();
function drawingFor(kind: FrostKind, w: number, h: number, keepClear: number): Drawing {
  const key = `${kind}:${Math.round(w)}:${Math.round(h)}:${Math.round(keepClear)}`;
  let d = drawings.get(key);
  if (!d) {
    d = draw(kind, w, h, keepClear);
    if (drawings.size > 6) drawings.clear();
    drawings.set(key, d);
  }
  return d;
}

/** Build the frost for a theme and size while nothing else is happening. */
export function prewarmMenuFrost(kind: FrostKind, w: number, h: number, keepClear: number): void {
  if (w > 0 && h > 0) drawingFor(kind, w, h, keepClear);
}

// Winter's crystals stop at the fourth branch and at 5 pt. Going two steps
// finer drew ~39k strokes (~900 KB of path text) on every open: about three
// seconds of JS and native work on an iPhone before the sheet could move,
// and the tap that asked for it was often lost. The finest strokes were
// under a point and barely visible at their opacity.
const CRYSTAL_DEPTH = 3;
const CRYSTAL_MIN = 5;

function draw(kind: FrostKind, w: number, h: number, keepClear: number): Drawing {
  const rnd = rng(23);
  const bottom = h - keepClear;
  const edgeDist = (x: number, y: number) => Math.min((bottom - y) / h, x / (w * 0.5), (w - x) / (w * 0.5));
  const crystals = ["", "", "", "", ""];
  if (kind === "winter") {
    const f = (n: number) => n.toFixed(1);
    const grow = (x: number, y: number, ang: number, len: number, depth: number) => {
      if (depth > CRYSTAL_DEPTH || len < CRYSTAL_MIN) return;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      if (y < bottom + 1 || y2 < bottom + 1) crystals[depth] += `M${f(x)} ${f(y)}L${f(x2)} ${f(y2)}`;
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const t = (i + 1) / (n + 1), bx = x + (x2 - x) * t, by = y + (y2 - y) * t;
        grow(bx, by, ang - 1.047, len * (0.3 + rnd() * 0.15), depth + 1);
        grow(bx, by, ang + 1.047, len * (0.3 + rnd() * 0.15), depth + 1);
      }
      grow(x2, y2, ang + (rnd() - 0.5) * 0.35, len * 0.8, depth + 1);
    };
    for (let i = 0; i < 70; i++) {
      const r = rnd();
      if (r < 0.4) grow(rnd() * w, bottom, -Math.PI / 2 + (rnd() - 0.5) * 1.3, 14 + rnd() * 26, 0);
      else if (r < 0.7) grow(0, h * (0.2 + rnd() * 0.8 * (bottom / h)), (rnd() - 0.5) * 1.3, 16 + rnd() * 30, 0);
      else grow(w, h * (0.2 + rnd() * 0.8 * (bottom / h)), Math.PI + (rnd() - 0.5) * 1.3, 16 + rnd() * 30, 0);
    }
  }
  let grain = "";
  if (kind === "winter" || kind === "plain") {
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * w, y = rnd() * bottom, s = (rnd() * 1.2 + 0.4).toFixed(1);
      if (edgeDist(x, y) > 0.3) continue;
      grain += `M${x.toFixed(1)} ${y.toFixed(1)}h${s}v${s}h-${s}z`;
    }
  }
  const drops: Drawing["drops"] = [];
  if (kind === "osaka" || kind === "jungle") {
    for (let i = 0; i < (kind === "osaka" ? 90 : 50); i++) {
      const x = rnd() * w, y = rnd() * bottom, r = (kind === "osaka" ? 1 : 0.8) + rnd() * (kind === "osaka" ? 3.5 : 2.8);
      if (edgeDist(x, y) <= 0.55) drops.push({ x, y, r });
    }
  }
  const blobs = kind === "hazy" ? [...Array(8)].map(() => ({ x: rnd() * w, y: rnd() * bottom, r: 80 + rnd() * 120, k: rnd() })) : [];
  const leaves = kind === "jungle" ? [...Array(6)].map((_, i) => ({ x: i < 3 ? -20 + rnd() * 60 : w - 40 + rnd() * 60, y: -10 + rnd() * 120, s: 40 + rnd() * 50, a: rnd() * 180 })) : [];
  return { crystals, grain, drops, blobs, leaves };
}

function Ramp({ p, from, to, children }: { p: SharedValue<number>; from: number; to: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [from, to], [0, 1], "clamp") }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

interface Props {
  kind: FrostKind;
  accent: RGB;
  width: number;
  height: number;
  /** Height at the bottom (the footer) that keeps clear of material. */
  keepClear: number;
  /** Reduced motion: show the finished frost at once. */
  still: boolean;
  /** The sheet's top corner radius, so the glass follows it. */
  radius: number;
}

function MenuFrost({ kind, accent, width: w, height: h, keepClear, still, radius }: Props) {
  const p = useSharedValue(still ? 1 : 0);
  const drift = useSharedValue(0);
  useEffect(() => {
    if (!still) p.value = withDelay(DELAY_MS, withTiming(1, { duration: RAMP_MS, easing: Easing.inOut(Easing.cubic) }));
    if (kind === "hazy" && !still) drift.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => { cancelAnimation(p); cancelAnimation(drift); };
  }, [kind, still, p, drift]);

  const tint = TINT[kind] ?? mix(accent, [9, 9, 11], 0.12);
  const [A, A2] = kind === "plain" ? [accent, accent] : ACCENT[kind];
  const d = useMemo(() => drawingFor(kind, w, h, keepClear), [kind, w, h, keepClear]);

  // iPhone blurs for real; Android has no live blur over a canvas theme
  // (SheetBackdrop), so its tint goes heavier to keep the menu readable.
  const blurProps = useAnimatedProps(() => ({ intensity: 3 + 57 * p.value }));
  const tintStyle = useAnimatedStyle(() => ({
    opacity: ANDROID ? 0.3 + 0.52 * p.value : 0.12 + 0.38 * p.value,
  }));
  const fogStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(drift.value, [0, 1], [-18, 18]) }, { translateY: interpolate(drift.value, [0, 1], [10, -10]) }],
  }));
  const bottom = h - keepClear;
  const tone: RGB = kind === "winter" ? [225, 238, 255] : A;
  const bloom: RGB = kind === "winter" ? [230, 242, 255] : A2;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderTopLeftRadius: radius, borderTopRightRadius: radius, overflow: "hidden" }]}>
      {ANDROID ? null : (
        <AnimatedBlurView intensity={still ? 60 : 3} animatedProps={blurProps} tint="dark" style={StyleSheet.absoluteFill} />
      )}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: rgb(tint) }, tintStyle]} />

      {(kind === "winter" || kind === "plain") && (
        <Ramp p={p} from={0} to={0.7}>
          <Svg width={w} height={h}>
            <Defs>
              <LinearGradient id="hz" x1="0" y1={bottom} x2="0" y2="0" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(tone)} stopOpacity={kind === "winter" ? 0.2 : 0.16} />
                <Stop offset="0.45" stopColor={rgb(tone)} stopOpacity={0.05} />
                <Stop offset="1" stopColor={rgb(tone)} stopOpacity={0.02} />
              </LinearGradient>
              <LinearGradient id="bl" x1="0" y1="0" x2="34" y2="0" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(bloom)} stopOpacity={0.16} />
                <Stop offset="1" stopColor={rgb(bloom)} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="br" x1={w} y1="0" x2={w - 34} y2="0" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(bloom)} stopOpacity={0.16} />
                <Stop offset="1" stopColor={rgb(bloom)} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="bb" x1="0" y1={bottom} x2="0" y2={bottom - 70} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(bloom)} stopOpacity={0.14} />
                <Stop offset="1" stopColor={rgb(bloom)} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#hz)" />
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#bl)" />
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#br)" />
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#bb)" />
          </Svg>
        </Ramp>
      )}
      {kind === "winter" && d.crystals.map((path, depth) => path ? (
        <Ramp key={depth} p={p} from={0.08 + depth * 0.14} to={0.4 + depth * 0.14}>
          <Svg width={w} height={h}>
            <Path d={path} stroke="rgb(236,246,255)" strokeOpacity={0.34 - depth * 0.05} strokeWidth={Math.max(0.45, 1.1 - depth * 0.2)} strokeLinecap="round" fill="none" />
          </Svg>
        </Ramp>
      ) : null)}
      {d.grain ? (
        <Ramp p={p} from={0.3} to={1}>
          <Svg width={w} height={h}>
            <Path d={d.grain} fill={kind === "winter" ? "#eaf4ff" : rgb(A2)} fillOpacity={0.2} />
          </Svg>
        </Ramp>
      ) : null}

      {kind === "hazy" && (
        <Ramp p={p} from={0} to={1}>
          <Animated.View style={[StyleSheet.absoluteFill, fogStyle]}>
            <Svg width={w} height={h}>
              <Defs>
                <RadialGradient id="fa" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={rgb(A)} stopOpacity={0.3} />
                  <Stop offset="1" stopColor={rgb(A)} stopOpacity={0} />
                </RadialGradient>
                <RadialGradient id="fb" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={rgb(A2)} stopOpacity={0.3} />
                  <Stop offset="1" stopColor={rgb(A2)} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              {d.blobs.map((b, i) => <Circle key={i} cx={b.x} cy={b.y} r={b.r} fill={b.k < 0.5 ? "url(#fa)" : "url(#fb)"} />)}
            </Svg>
          </Animated.View>
        </Ramp>
      )}

      {kind === "osaka" && (
        <Ramp p={p} from={0} to={1}>
          <Svg width={w} height={h}>
            <Defs>
              <LinearGradient id="st" x1="0" y1="0" x2="0" y2={bottom} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#fff" stopOpacity={0.04} />
                <Stop offset="1" stopColor="#fff" stopOpacity={0.12} />
              </LinearGradient>
              <RadialGradient id="gl" cx={0} cy={bottom} r={w * 0.9} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(A)} stopOpacity={0.35} />
                <Stop offset="1" stopColor={rgb(A)} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id="gr" cx={w} cy={bottom} r={w * 0.9} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={rgb(A2)} stopOpacity={0.35} />
                <Stop offset="1" stopColor={rgb(A2)} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#st)" />
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#gl)" />
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#gr)" />
          </Svg>
        </Ramp>
      )}
      {d.drops.length ? (
        <Ramp p={p} from={0.35} to={1}>
          <Svg width={w} height={h}>
            {d.drops.map((o, i) => (
              <React.Fragment key={i}>
                <Circle cx={o.x} cy={o.y} r={o.r} fill={kind === "osaka" ? "#fff" : "rgb(230,255,235)"} fillOpacity={kind === "osaka" ? 0.14 : 0.16} />
                {kind === "osaka" ? <Circle cx={o.x - o.r * 0.35} cy={o.y - o.r * 0.35} r={o.r * 0.28} fill="#fff" fillOpacity={0.5} /> : null}
              </React.Fragment>
            ))}
          </Svg>
        </Ramp>
      ) : null}

      {kind === "jungle" && (
        <Ramp p={p} from={0} to={1}>
          <Svg width={w} height={h}>
            <Defs>
              <LinearGradient id="mi" x1="0" y1={bottom} x2="0" y2={bottom * 0.2} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="rgb(215,245,220)" stopOpacity={0.24} />
                <Stop offset="1" stopColor="rgb(215,245,220)" stopOpacity={0} />
              </LinearGradient>
              <RadialGradient id="lf" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#000" stopOpacity={0.34} />
                <Stop offset="0.7" stopColor="#000" stopOpacity={0.16} />
                <Stop offset="1" stopColor="#000" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={w} height={bottom} fill="url(#mi)" />
            {d.leaves.map((l, i) => (
              <Ellipse key={i} cx={l.x} cy={l.y} rx={l.s * 1.2} ry={l.s * 0.46} fill="url(#lf)" rotation={l.a} origin={`${l.x}, ${l.y}`} />
            ))}
          </Svg>
        </Ramp>
      )}
    </View>
  );
}

export default memo(MenuFrost);
