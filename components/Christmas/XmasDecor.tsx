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
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { christmasDecorShown } from "../../libs/christmasDecor";

/** Whether to draw the decorations now: switched on, and before 7 January. */
export function useChristmasDecor(): boolean {
  return christmasDecorShown(useAppPrefs().christmasDecor);
}

type Palette = {
  red: string; fold: string; ribbonEdge: string; knot: string;
  trim: string; trimOpacity: number; edge: string;
  wire: string; bulbs: readonly [string, string, string, string];
};

const MONO_THEMES = new Set(["minimal", "scroller", "hacker", "war"]);

/** The set's colours for the current theme. `ink` is the icon colour beside it. */
function usePalette(ink: string): Palette {
  const { theme, isLight } = useAppTheme();
  if (MONO_THEMES.has(theme)) {
    return {
      red: ink, fold: "transparent", ribbonEdge: "transparent", knot: ink,
      trim: ink, trimOpacity: 0.55, edge: "transparent",
      wire: ink, bulbs: [ink, ink, ink, ink],
    };
  }
  return {
    red: "hsla(355, 75%, 48%, 1)",
    fold: "hsla(355, 80%, 36%, 1)",
    ribbonEdge: "hsla(357, 85%, 26%, 1)",
    knot: "hsla(355, 80%, 36%, 1)",
    trim: "hsla(0, 0%, 100%, 1)",
    trimOpacity: 1,
    edge: isLight ? "hsla(0, 0%, 0%, 0.38)" : "hsla(0, 0%, 0%, 0.2)",
    wire: isLight ? "hsla(132, 53%, 35%, 1)" : "hsla(138, 45%, 34%, 1)",
    bulbs: isLight
      ? ["hsla(41, 100%, 39%, 1)", "hsla(339, 67%, 52%, 1)", "hsla(132, 54%, 40%, 1)", "hsla(208, 77%, 47%, 1)"]
      : ["hsla(44, 100%, 67%, 1)", "hsla(0, 100%, 68%, 1)", "hsla(133, 100%, 75%, 1)", "hsla(205, 100%, 74%, 1)"],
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
      position: "absolute", left: box * 0.3, top: -box * 0.22, width: box * 0.72, height: box * 0.54,
      transform: [{ rotate: "15deg" }],
    }}>
      <Svg width="100%" height="100%" viewBox="0 0 32 24">
        <Path d="M3 20Q8 4 20 3Q28 3 29 13L26 14Q24 8 19 9Q14 11 13 20Z" fill={p.red} />
        <Path d="M3 20Q8 4 20 3" fill="none" stroke={p.fold} strokeWidth={1.2} />
        <Rect x={1} y={17.5} width={17} height={5.5} rx={2.75} fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} strokeWidth={0.8} />
        <Circle cx={27.5} cy={15} r={3.2} fill={p.trim} fillOpacity={p.trimOpacity} stroke={p.edge} strokeWidth={0.8} />
      </Svg>
    </View>
  );
});

const SWAG = 24;

/** A string of lights across `width`: one swag and bulb every 24pt. */
function XmasLights({ width, palette }: { width: number; palette: Palette }) {
  const count = Math.max(1, Math.floor(width / SWAG));
  const span = width / count;
  let wire = "M0 1.5";
  for (let i = 0; i < count; i++) wire += `Q${(i + 0.5) * span} 7 ${(i + 1) * span} 1.5`;
  return (
    <Svg width={width} height={10}>
      <Path d={wire} fill="none" stroke={palette.wire} strokeWidth={1} strokeOpacity={0.8} />
      {Array.from({ length: count }, (_, i) => (
        <Circle key={i} cx={(i + 0.5) * span} cy={6.3} r={2} fill={palette.bulbs[i % 4]} />
      ))}
    </Svg>
  );
}

/** Ribbon bow, flat so it reads on every theme. */
function XmasBow({ width, palette }: { width: number; palette: Palette }) {
  return (
    <Svg width={width} height={width * 70 / 120} viewBox="0 0 120 70">
      <Path d="M60 30C42 6 14 4 12 20C10 36 38 40 60 30Z" fill={palette.red} stroke={palette.ribbonEdge} strokeWidth={3} />
      <Path d="M60 30C78 6 106 4 108 20C110 36 82 40 60 30Z" fill={palette.red} stroke={palette.ribbonEdge} strokeWidth={3} />
      <Path d="M56 34L40 66L48 62L52 68L60 38Z" fill={palette.red} stroke={palette.ribbonEdge} strokeWidth={2.4} />
      <Path d="M64 34L80 66L72 62L68 68L60 38Z" fill={palette.red} stroke={palette.ribbonEdge} strokeWidth={2.4} />
      <Rect x={52} y={22} width={16} height={16} rx={5} fill={palette.knot} stroke={palette.ribbonEdge} strokeWidth={3} />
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
  const inset = Math.max(12, radius);
  const bowWidth = bow === "sm" ? 20 : 26;
  return (
    <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      {width > inset * 2 + SWAG ? (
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
