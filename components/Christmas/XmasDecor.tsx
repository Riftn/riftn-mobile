/**
 * Christmas decorations (libs/christmasDecor): Santa hat, string lights, bow
 * and a snowy Home, in react-native-svg. Web draws the same shapes
 * (src/components/app/christmas/XmasDecor.tsx).
 *
 * Overlays never take room or taps: each one is absolutely placed inside the
 * box it decorates, with pointerEvents off. Colours are hsla() so System
 * Light's tone pass (libs/jsx/tone.js) leaves them alone; one-colour themes
 * (Minimal, Scroller, Hacker, War) draw the whole set in the icon colour.
 */
import React, { memo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { christmasDecorShown } from "../../libs/christmasDecor";

/** Whether to draw the decorations now: switched on, and before 7 January. */
export function useChristmasDecor(): boolean {
  return christmasDecorShown(useAppPrefs().christmasDecor);
}

type Palette = {
  red: string; fold: string;
  trim: string; trimOpacity: number; edge: string;
  wire: string; bulbs: readonly [string, string, string];
};

const MONO_THEMES = new Set(["minimal", "scroller", "hacker", "war"]);

/** The set's colours for the current theme. `ink` is the icon colour beside it. */
function usePalette(ink: string): Palette {
  const { theme, isLight } = useAppTheme();
  if (MONO_THEMES.has(theme)) {
    return {
      red: ink, fold: ink,
      trim: ink, trimOpacity: 0.55, edge: "transparent",
      wire: ink, bulbs: [ink, ink, ink],
    };
  }
  return {
    red: "hsla(353, 88%, 59%, 1)",
    fold: "hsla(348, 78%, 41%, 1)",
    trim: "hsla(0, 0%, 100%, 1)",
    trimOpacity: 1,
    edge: isLight ? "hsla(0, 0%, 0%, 0.38)" : "hsla(0, 0%, 0%, 0.2)",
    wire: isLight ? "hsla(153, 30%, 30%, 1)" : theme === "winter" ? "hsla(205, 46%, 72%, 1)" : "hsla(96, 25%, 73%, 1)",
    bulbs: isLight
      ? ["hsla(35, 100%, 35%, 1)", "hsla(346, 75%, 44%, 1)", "hsla(166, 100%, 26%, 1)"]
      : theme === "winter"
        ? ["hsla(42, 100%, 76%, 1)", "hsla(203, 100%, 82%, 1)", "hsla(202, 100%, 98%, 1)"]
        : ["hsla(42, 100%, 76%, 1)", "hsla(353, 100%, 70%, 1)", "hsla(159, 71%, 64%, 1)"],
  };
}

/**
 * Santa hat over the top corner of a bell or avatar. Put it inside a box the
 * size of that thing (`box`); it hangs a little above it, inside the button.
 */
export const XmasHat = memo(function XmasHat({ box, ink = "hsla(0, 0%, 100%, 1)" }: { box: number; ink?: string }) {
  const p = usePalette(ink);
  return (
    <View pointerEvents="none" style={{
      position: "absolute", left: box * 0.27, top: -box * 0.22, width: box * 0.72, height: box * 0.54,
      transform: [{ rotate: "10deg" }],
    }}>
      <Svg width="100%" height="100%" viewBox="0 0 32 24">
        <Path fill={p.red} d="M2 19C4 8 10 1 19 1C26 1 29 7 29 14L26 15Q24 10 19 9L21 18Z" />
        <Path fill={p.fold} fillOpacity={0.8} d="M10 18Q18 15 18 7Q25 7 28 14L26 15Q24 11 20 10L21 18Z" />
        <Path fill={p.trim} fillOpacity={0.45} d="M6 13Q10 3 19 3Q12 5 6 13Z" />
        <Path fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} d="M1 19Q1 17 4 16Q12 14 21 16Q24 17 23 21Q22 23 19 22Q12 21 4 23Q1 23 1 19Z" strokeWidth="1" />
        <Circle fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} cx="27.5" cy="15" r="3.9" strokeWidth="1" />
      </Svg>
    </View>
  );
});

// Fit a whole number of arcs on either side of the bow, even on tablets.
const pendants = [0, 1, 2, 2, 1, 0] as const;

function XmasLights({ width, palette: p }: { width: number; palette: Palette }) {
  const count = 2 * Math.max(1, Math.round(width / 240));
  const span = width / count;
  const perArc = Math.max(1, Math.round(span / 20));
  return (
    <Svg width={width} height={12}>
      {Array.from({ length: count }, (_, arc) => (
        <G key={arc} transform={`translate(${span * arc} 0)`}>
          <Path d={`M0 1Q${span / 2} 7 ${span} 1`} fill="none" stroke={p.wire} strokeOpacity={0.55} />
          {Array.from({ length: perArc }, (_, i) => {
            const t = (i + 0.5) / perArc;
            const color = p.bulbs[pendants[Math.floor(t * pendants.length)]];
            return (
              <G key={i} transform={`translate(${span * t} ${1 + 12 * t * (1 - t)}) rotate(${(0.5 - t) * 32})`}>
                <Circle cy={3.5} r={5} fill={color} fillOpacity={0.11} />
                <Circle cy={3.5} r={3.3} fill={color} fillOpacity={0.22} />
                <Path d="M0 0V2" stroke={p.wire} strokeWidth={2} strokeOpacity={0.55} />
                <Ellipse cy={3.5} rx={1.85} ry={2.55} fill={color} />
                <Path d="M-.6 2.5V3.5" stroke={p.trim} strokeLinecap="round" />
              </G>
            );
          })}
        </G>
      ))}
    </Svg>
  );
}

function XmasBow({ width, palette: p }: { width: number; palette: Palette }) {
  return (
    <Svg width={width} height={width * 70 / 120} viewBox="0 0 120 70">
      <Path fill={p.fold} fillOpacity={0.8} d="M55 29Q44 48 22 58L39 57L42 68L60 37L78 68L81 57L98 58Q76 48 65 29Z" />
      <Path fill={p.red} fillRule="evenodd" d="M60 26C35 -2 5 -5 5 19S22 52 60 34C98 52 115 43 115 19S85 -2 60 26ZM49 29Q12 10 16 24Q19 37 49 29ZM71 29Q108 10 104 24Q101 37 71 29Z" />
      <Path fill={p.trim} fillOpacity={0.45} d="M11 17Q18 -6 50 21Q21 5 11 17ZM109 17Q102 -6 70 21Q99 5 109 17Z" />
      <Rect fill={p.bulbs[0]} stroke={p.fold} x="50" y="19" width="20" height="22" rx="7" strokeWidth="3" />
    </Svg>
  );
}

/**
 * Lights along the top edge and a bow at the top centre of a nav pill. Last
 * child of the pill; fills its box and clips to its corners.
 */
export const XmasPillDecor = memo(function XmasPillDecor({ radius, ink, bow = "md" }: {
  radius: number;
  ink: string;
  bow?: "sm" | "md";
}) {
  const palette = usePalette(ink);
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const inset = Math.min(28, Math.max(12, radius));
  const bowWidth = bow === "sm" ? 20 : 26;
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      {width > inset * 2 + 40 ? (
        <View style={{ position: "absolute", top: 1, left: inset }}>
          <XmasLights width={width - inset * 2} palette={palette} />
        </View>
      ) : null}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}>
        <XmasBow width={bowWidth} palette={palette} />
      </View>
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
