/** The first activity row after a launch is drawn in, tile by tile: a brush goes
    round each ring, the face comes up inside it, the word tag lands last.
    Same timing as web (stories.css). */
import React, { createContext, useContext, useEffect, useId, useState } from "react";
import { I18nManager, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { alongSquare, isSquaring, longFrame, squareFrame } from "./squareFrame";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

const STEP = 60;
/** The rest of a long row is past the edge, so it goes with the last one. */
const LAST = 11;
const DONE = LAST * STEP + 750;
const travel = Easing.bezierFn(0.45, 0, 0.1, 1);
const arrive = Easing.bezierFn(0.25, 0.8, 0.25, 1);

/** How far one part is, 0 to 1, for a tile that starts at `at`. */
function part(clock: number, at: number, delay: number, length: number) {
  "worklet";
  return Math.min(1, Math.max(0, (clock - at - delay) / length));
}

interface RowPaint { clock: SharedValue<number>; light: SharedValue<number>; painting: boolean }
const Paint = createContext<RowPaint | null>(null);
const TileAt = createContext(0);

let painted = false;

/** Draws the row once per launch, starting when it stops holding. */
export function useRowPaint(holding: boolean): RowPaint {
  const still = useReducedMotion();
  const [painting, setPainting] = useState(() => !painted && !still);
  const clock = useSharedValue(painting ? 0 : DONE);
  // One light for the whole row, so it runs on from the empty seats into the tiles.
  const light = useSharedValue(0);
  const waiting = holding || painting;
  useEffect(() => {
    if (!waiting) return;
    // It only brightens and dims, so it stays on with system animations off.
    light.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear, reduceMotion: ReduceMotion.Never }), -1, false, undefined, ReduceMotion.Never);
    return () => { cancelAnimation(light); light.value = 0; };
  }, [waiting, light]);
  useEffect(() => {
    if (holding || !painting) return;
    painted = true;
    clock.value = withTiming(DONE, { duration: DONE, easing: Easing.linear });
    const id = setTimeout(() => setPainting(false), DONE + 50);
    return () => clearTimeout(id);
  }, [holding, painting, clock]);
  return React.useMemo(() => ({ clock, light, painting }), [clock, light, painting]);
}

export const RowPaintProvider = Paint.Provider;

/** Gives every tile its place in the drawing. */
export function PaintedTiles({ children }: React.PropsWithChildren) {
  return (
    <>
      {React.Children.toArray(children).map((child, index) => (
        <TileAt.Provider key={(child as React.ReactElement).key ?? index} value={Math.min(index, LAST) * STEP}>{child}</TileAt.Provider>
      ))}
    </>
  );
}

export const useIsPainting = () => !!useContext(Paint)?.painting;

function useTile() {
  const paint = useContext(Paint);
  const at = useContext(TileAt);
  const finished = useSharedValue(DONE);
  const dark = useSharedValue(0);
  return { clock: paint?.clock ?? finished, light: paint?.light ?? dark, at };
}

/** The picture: fades up and grows to its size. */
export function PaintedFace({ children }: React.PropsWithChildren) {
  const { clock, at } = useTile();
  const style = useAnimatedStyle(() => {
    const k = arrive(part(clock.value, at, 170, 460));
    return { opacity: k, transform: [{ scale: 0.82 + 0.18 * k }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** The light passing over an empty seat, 0 to 1. Each tile gets it a little after the one before. */
function glow(light: number, at: number) {
  "worklet";
  const turn = (((light - (at / STEP) * 0.08) % 1) + 1) % 1;
  return turn < 0.6 ? 0.5 - 0.5 * Math.cos((turn / 0.6) * 2 * Math.PI) : 0;
}

/** An out-of-focus circle. */
function SoftDisc({ size, color, opacity }: { size: number; color: string; opacity: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0.6" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The empty seat: a blurry circle with a light passing over it. A tile keeps the
    same one while the row loads and until its own picture comes up. */
export function EmptySeat({ size, color, light }: { size: number; color: string; light: number }) {
  const { clock, light: passing, at } = useTile();
  const leaving = useAnimatedStyle(() => ({ opacity: 1 - part(clock.value, at, 200, 380) }));
  const shine = useAnimatedStyle(() => ({ opacity: glow(passing.value, at) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.middle, leaving]} pointerEvents="none">
      <SoftDisc size={size} color={color} opacity={0.17} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.middle, shine]}><SoftDisc size={size} color="hsla(0,0%,100%,1)" opacity={light} /></Animated.View>
    </Animated.View>
  );
}

/** The two soft lines beside it on a full pill. */
export function EmptyLines({ color, light, style }: { color: string; light: number; style?: StyleProp<ViewStyle> }) {
  const { clock, light: passing, at } = useTile();
  const leaving = useAnimatedStyle(() => ({ opacity: 1 - part(clock.value, at, 200, 380) }));
  const shine = useAnimatedStyle(() => ({ opacity: glow(passing.value - 0.06, at) }));
  return (
    <Animated.View style={[styles.lines, style, leaving]} pointerEvents="none">
      {[64, 44].map((width) => (
        <View key={width} style={[styles.line, { width }]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.17 }]} />
          <Animated.View style={[StyleSheet.absoluteFill, shine]}><View style={[StyleSheet.absoluteFill, { backgroundColor: "hsla(0,0%,100%,1)", opacity: light }]} /></Animated.View>
        </View>
      ))}
    </Animated.View>
  );
}

/** The ring, drawn round once from the top with a round brush tip. Square on
    the themes that square every corner, so it never turns from round to square. */
export function PaintedRing({ size, width, color }: { size: number; width: number; color: string }) {
  const { clock, at } = useTile();
  const squared = isSquaring();
  const side = size - width;
  const radius = side / 2;
  const length = squared ? 4 * side : 2 * Math.PI * radius;
  const tip = width * 1.7;
  const line = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - travel(part(clock.value, at, 0, 640))) }));
  const brush = useAnimatedStyle(() => {
    const t = clock.value - at;
    const opacity = Math.min(1, Math.max(0, t / 60)) * Math.min(1, Math.max(0, (640 - t) / 140));
    const done = travel(part(clock.value, at, 0, 640));
    if (squared) {
      const { x, y } = alongSquare(done, side);
      return { opacity, transform: [{ translateX: x }, { translateY: y }] };
    }
    return { opacity, transform: [{ rotate: `${360 * done}deg` }] };
  });
  return (
    <View style={[styles.ring, { left: 0, top: 0, width: size, height: size }]} pointerEvents="none">
      {squared ? (
        <Svg width={size} height={size}>
          <AnimatedPath d={squareFrame(size, width)} fill="none" stroke={color} strokeWidth={width} strokeDasharray={[length, length]} animatedProps={line} />
        </Svg>
      ) : (
        <Svg width={size} height={size} style={styles.turned}>
          <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={width} strokeDasharray={[length, length]} animatedProps={line} />
        </Svg>
      )}
      <Animated.View style={[styles.ring, { left: 0, top: 0, width: size, height: size, alignItems: "center" }, brush]}>
        <View style={{ width: tip, height: tip, borderRadius: tip / 2, marginTop: (width - tip) / 2, backgroundColor: color }} />
      </Animated.View>
    </View>
  );
}

/** The ring of a place, drawn round all of its faces, without the brush tip. */
export function PaintedLongRing({ size, wide, width, color, circles, painting }: { size: number; wide: number; width: number; color: string; circles: number; painting: boolean }) {
  const { clock, at } = useTile();
  const squared = isSquaring();
  let length = 2 * (wide - size) + (squared ? 4 : Math.PI) * (size - width);
  let d = squared ? squareFrame(size, width, wide) : longFrame(size, width, wide);
  if (!squared && circles > 1) {
    const r = (size - width) / 2;
    const step = (wide - size) / (circles - 1);
    const rise = Math.sqrt(r * r - step * step / 4);
    const top = size / 2 - rise;
    const bottom = size / 2 + rise;
    const join = (i: number) => size / 2 + (i + 0.5) * step;
    const arc = `A${r} ${r} 0`;
    d = `M${join(0)} ${top}`;
    for (let i = 1; i < circles - 1; i++) d += `${arc} 0 1 ${join(i)} ${top}`;
    d += `${arc} 1 1 ${join(circles - 2)} ${bottom}`;
    for (let i = circles - 3; i >= 0; i--) d += `${arc} 0 1 ${join(i)} ${bottom}`;
    d += `${arc} 1 1 ${join(0)} ${top}Z`;
    length = r * (2 * Math.PI + 4 * (circles - 1) * Math.asin(step / (2 * r)));
  }
  const line = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - travel(part(clock.value, at, 0, 640))) }));
  return (
    <View style={[styles.ring, { left: 0, top: 0, width: wide, height: size }]} pointerEvents="none">
      <Svg width={wide} height={size}>
        {painting ? <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={[length, length]} animatedProps={line} />
          : <Path d={d} fill="none" stroke={color} strokeWidth={width} />}
      </Svg>
    </View>
  );
}

/** Each face of a place is cut out around the next one, so the theme shows between them. `step` is how far apart
    they are, `mirror` starts from the right. */
export function crowdCutout(count: number, size: number, step: number, gap: number, squared: boolean, mirror = false) {
  const wide = size + (count - 1) * step;
  const middle = size / 2;
  const r = middle + gap;
  const at = (x: number) => (mirror ? wide - x : x);
  const [back, round] = mirror ? [1, 0] : [0, 1];
  let shape = `M0 ${-gap}H${wide}V${size + gap}H0Z`;
  for (let next = 1; next < count; next += 1) {
    const left = next * step;
    const x = left + middle;
    shape += squared
      ? `M${at(left - gap)} ${-gap}H${at(left)}V${size + gap}H${at(left - gap)}Z`
      : `M${at(x)} ${middle - r}A${r} ${r} 0 0 ${back} ${at(x)} ${middle + r}V${size}A${middle} ${middle} 0 0 ${round} ${at(x)} 0Z`;
  }
  return shape;
}

export function CrowdCutout({ count, size, step, gap }: { count: number; size: number; step: number; gap: number }) {
  const wide = size + (count - 1) * step;
  return (
    <Svg width={wide} height={size}>
      <Path d={crowdCutout(count, size, step, gap, isSquaring(), I18nManager.isRTL)} fill="#000" fillRule="evenodd" />
    </Svg>
  );
}

/** The word tag lands on the face. */
export function PaintedTag({ children, style }: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { clock, at } = useTile();
  const landing = useAnimatedStyle(() => {
    const k = arrive(part(clock.value, at, 470, 280));
    return { opacity: Math.min(1, k * 1.8), transform: [{ translateY: 3 - 3 * k }, { scale: 0.55 + 0.45 * k }] };
  });
  return <Animated.View style={[style, landing]}>{children}</Animated.View>;
}

/** Every tag hangs the same 4pt under its ring: its middle, up from the ring's foot. */
export const TAG_MIDDLE = 4;
/** The tile's square with a rounded slot for the tag taken out of its bottom
    edge. The slot opens as the tag lands. */
export function PaintedCutout({ size, wide = size, tagWidth, tagHeight, gap, plus = false }: { size: number; /** Longer than it is high, for a place with many faces. */ wide?: number; tagWidth: number; tagHeight: number; gap: number; plus?: boolean }) {
  const { clock, at } = useTile();
  const hole = plus ? plusHole(size, PLUS / 2) : "";
  const shape = useAnimatedProps(() => ({ d: tagCutout(size, wide, tagWidth, tagHeight, gap, arrive(part(clock.value, at, 470, 280))) + hole }));
  return (
    <Svg width={wide} height={size}>
      <AnimatedPath d={tagCutout(size, wide, tagWidth, tagHeight, gap, 1) + hole} fill="#000" fillRule="evenodd" animatedProps={shape} />
    </Svg>
  );
}

/** The + on your own circle, in points. */
export const PLUS = 18;
/** Room for the + at the right edge, `y` down, square where every corner is. */
function plusHole(size: number, y: number) {
  const r = PLUS / 2 + 2;
  const x = size - PLUS / 2;
  return isSquaring() ? `M${x - r} ${y - r}H${x + r}V${y + r}H${x - r}Z` : `M${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}A${r} ${r} 0 0 1 ${x - r} ${y}Z`;
}

/** The same square with only the + taken out, at the top or the bottom corner. */
export function PlusCutout({ size, bottom }: { size: number; bottom?: boolean }) {
  return (
    <Svg width={size} height={size}>
      <Path d={`M0 0H${size}V${size}H0Z${plusHole(size, bottom ? size - PLUS / 2 : PLUS / 2)}`} fill="#000" fillRule="evenodd" />
    </Svg>
  );
}

function tagCutout(size: number, wide: number, tagWidth: number, tagHeight: number, gap: number, open: number) {
  "worklet";
  const square = `M0 0H${wide}V${size}H0Z`;
  if (open <= 0) return square;
  const r = (tagHeight / 2 + gap) * open;
  const middle = size - TAG_MIDDLE;
  const half = (tagWidth / 2 + gap) * open;
  const left = wide / 2 - half + r;
  const right = wide / 2 + half - r;
  return `${square}M${left} ${middle - r}H${right}A${r} ${r} 0 0 1 ${right} ${middle + r}H${left}A${r} ${r} 0 0 1 ${left} ${middle - r}Z`;
}

/** Name and detail slide in where the seat's two bars were. */
export function PaintedWords({ children, style }: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { clock, at } = useTile();
  const slide = useAnimatedStyle(() => {
    const k = arrive(part(clock.value, at, 300, 380));
    return { opacity: k, transform: [{ translateX: 8 * k - 8 }] };
  });
  return <Animated.View style={[style, slide]} pointerEvents="none">{children}</Animated.View>;
}

const styles = StyleSheet.create({
  middle: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute" },
  lines: { gap: 6 },
  line: { height: 8, borderRadius: 4, overflow: "hidden" },
  turned: { transform: [{ rotate: "-90deg" }] },
});
