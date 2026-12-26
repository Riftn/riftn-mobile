/** The first activity row after a launch is drawn in, tile by tile: a brush goes
    round each ring, the face comes up inside it, the word tag lands last.
    Same timing as web (stories.css). */
import React, { createContext, useContext, useEffect, useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";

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

interface RowPaint { clock: SharedValue<number>; painting: boolean }
const Paint = createContext<RowPaint | null>(null);
const TileAt = createContext(0);

let painted = false;

/** Draws the row once per launch, starting when it stops holding. */
export function useRowPaint(holding: boolean): RowPaint {
  const still = useReducedMotion();
  const [painting, setPainting] = useState(() => !painted && !still);
  const clock = useSharedValue(painting ? 0 : DONE);
  useEffect(() => {
    if (holding || !painting) return;
    painted = true;
    clock.value = withTiming(DONE, { duration: DONE, easing: Easing.linear });
    const id = setTimeout(() => setPainting(false), DONE + 50);
    return () => clearTimeout(id);
  }, [holding, painting, clock]);
  return React.useMemo(() => ({ clock, painting }), [clock, painting]);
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
  return { clock: paint?.clock ?? finished, at };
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

/** The empty seat under the picture and its ring's track, gone once the picture is there. */
export function PaintedSeat({ size, outer, width, color }: { size: number; outer: number; width: number; color: string }) {
  const { clock, at } = useTile();
  const style = useAnimatedStyle(() => ({ opacity: 1 - part(clock.value, at, 170, 290) }));
  return (
    <View style={[StyleSheet.absoluteFill, styles.middle]} pointerEvents="none">
      <Animated.View style={[styles.middle, { width: outer, height: outer, borderRadius: outer / 2, borderWidth: width, borderColor: color }, style]}>
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
      </Animated.View>
    </View>
  );
}

/** The ring, drawn round once from the top with a round brush tip. */
export function PaintedRing({ size, width, color }: { size: number; width: number; color: string }) {
  const { clock, at } = useTile();
  const radius = (size - width) / 2;
  const length = 2 * Math.PI * radius;
  const tip = width * 1.7;
  const line = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - travel(part(clock.value, at, 0, 640))) }));
  const brush = useAnimatedStyle(() => {
    const t = clock.value - at;
    return {
      opacity: Math.min(1, Math.max(0, t / 60)) * Math.min(1, Math.max(0, (640 - t) / 140)),
      transform: [{ rotate: `${360 * travel(part(clock.value, at, 0, 640))}deg` }],
    };
  });
  return (
    <View style={[styles.ring, { left: 0, top: 0, width: size, height: size }]} pointerEvents="none">
      <Svg width={size} height={size} style={styles.turned}>
        <AnimatedCircle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={width} strokeDasharray={[length, length]} animatedProps={line} />
      </Svg>
      <Animated.View style={[styles.ring, { left: 0, top: 0, width: size, height: size, alignItems: "center" }, brush]}>
        <View style={{ width: tip, height: tip, borderRadius: tip / 2, marginTop: (width - tip) / 2, backgroundColor: color }} />
      </Animated.View>
    </View>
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

/** The tile's square with a rounded slot for the tag taken out of its bottom
    edge. The slot opens as the tag lands. */
export function PaintedCutout({ size, tagWidth, tagHeight, gap }: { size: number; tagWidth: number; tagHeight: number; gap: number }) {
  const { clock, at } = useTile();
  const shape = useAnimatedProps(() => ({ d: tagCutout(size, tagWidth, tagHeight, gap, arrive(part(clock.value, at, 470, 280))) }));
  return (
    <Svg width={size} height={size}>
      <AnimatedPath d={tagCutout(size, tagWidth, tagHeight, gap, 1)} fill="#000" fillRule="evenodd" animatedProps={shape} />
    </Svg>
  );
}

function tagCutout(size: number, tagWidth: number, tagHeight: number, gap: number, open: number) {
  "worklet";
  const square = `M0 0H${size}V${size}H0Z`;
  if (open <= 0) return square;
  const r = (tagHeight / 2 + gap) * open;
  const middle = size - tagHeight / 2;
  const half = (tagWidth / 2 + gap) * open;
  const left = size / 2 - half + r;
  const right = size / 2 + half - r;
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

export function PaintedBars({ children, style }: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { clock, at } = useTile();
  const fade = useAnimatedStyle(() => ({ opacity: 1 - part(clock.value, at, 300, 240) }));
  return <Animated.View style={[style, fade]} pointerEvents="none">{children}</Animated.View>;
}

const styles = StyleSheet.create({
  middle: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute" },
  turned: { transform: [{ rotate: "-90deg" }] },
});
