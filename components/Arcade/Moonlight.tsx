import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

// A still first frame, even offline. The street owns the only power-up clock.
const stars = Array.from({ length: 3 }, (_, layer) => {
  let seed = 193 + layer;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return Array.from({ length: [960, 450, 122][layer] }, () =>
    `M${Math.round(next() * 2400 - 1200)} ${Math.round(next() * 490)}h.1`
  ).join("");
});

// Two irregular star clouds on either side of the same dust lane as the street.
function galaxy(tall: boolean) {
  let seed = 937;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return Array.from({ length: 3 }, (_, layer) => Array.from({ length: 480 }, () => {
    const x = Math.round(next() * (tall ? 400 : 920) - 70);
    const lane = 320 - x * (tall ? 1.36 : .53) + 14 * Math.sin(.022 * x) + 4 * Math.cos(.061 * x);
    const y = lane + (next() < .5 ? -1 : 1) * (8 + next() * next() * 86);
    return `M${x} ${Math.round(y)}h.1`;
  }).join(""));
}

export function Moonlight() {
  const { width, height } = useWindowDimensions();
  // Measure from the centre in thousandths of screen height, like the sky in the street.
  const span = 1000 * width / Math.max(height, 1);
  const tall = span <= 850;
  const dust = React.useMemo(() => galaxy(tall), [tall]);
  const x = tall ? -94 : -222, y = tall ? 158 : 147, r = tall ? 22 : 36;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
      <Svg width="100%" height="100%" viewBox={`${-span / 2} 0 ${span} 1000`}>
        <Defs>
          <LinearGradient id="midnight" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor="#020513" />
            <Stop offset=".39" stopColor="#101e38" />
            <Stop offset=".57" stopColor="#030713" />
            <Stop offset="1" stopColor="#010207" />
          </LinearGradient>
          <RadialGradient id="haze">
            <Stop offset="0" stopColor="#accfff" stopOpacity=".52" />
            <Stop offset=".28" stopColor="#779fdc" stopOpacity=".2" />
            <Stop offset="1" stopColor="#456ca8" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="stardust">
            <Stop offset="0" stopColor="#b69aff" stopOpacity=".22" />
            <Stop offset="1" stopColor="#6359ba" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="disc" cx="70%" cy="65%" r="74%">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset=".7" stopColor="#cedbee" />
            <Stop offset="1" stopColor="#7b88a1" />
          </RadialGradient>
        </Defs>
        <Rect x={-span / 2} width={span} height={1000} fill="url(#midnight)" />
        {Array.from({ length: 10 }, (_, i) => {
          const u = (i - 1) * (tall ? 32 : 77);
          return <Circle key={i} cx={u} cy={320 - u * (tall ? 1.36 : .53) + 14 * Math.sin(.022 * u)} r={i % 3 ? 66 : 91} fill="url(#stardust)" />;
        })}
        {dust.map((d, i) => <Path key={i} d={d} stroke={i === 1 ? "#ffcced" : "#c2caff"} strokeLinecap="round" strokeWidth={.7 + i * .33} opacity={.38 - i * .1} />)}
        {stars.map((d, i) => <Path key={i} d={d} stroke="#d6e5ff" strokeLinecap="round" strokeWidth={.75 + i * .62} opacity={.32 + i * .24} />)}
        <Circle cx={x} cy={y} r={r * 5} fill="url(#haze)" />
        <Circle cx={x} cy={y} r={r} fill="url(#disc)" stroke="#dce8ff" />
        <Path transform={`translate(${x} ${y}) scale(${r / 22})`} fill="#67748f" opacity=".42"
          d="M-18 -5Q-14 -14 -9 -12L-7 -16L-2 -13L2 -15L4 -11L1 -8L5 -4L0 -2L-3 -5L-9 -3L-7 2L-10 6L-8 12L-14 9L-17 1ZM6 -9L10 -13L15 -9L14 -5L18 -2L12 3L6 -1L8 -4ZM-4 3L0 2L3 6L0 8L-5 5Z" />
        <Path transform={`translate(${x} ${y + r * 2.45})`} fill="#0b162a" stroke="#92acd2" strokeWidth=".8" opacity=".68"
          d="M-152 -18Q-112 -27 -90 -19Q-81 -24 -73 -20Q-63 -15 -63 -11Q-51 -15 -44 -8L-35 -7Q-29 -10 -22 -3Q-11 -7 -4 0Q9 -5 16 1Q33 -1 35 -7Q43 -14 51 -11Q60 -21 77 -14L134 -19Q65 22 -21 17Z" />
        <Path d="M-1200 200L-108 346V397L-125 412V545L-98 569L-107 590V704L-1200 980ZM1200 200L108 346V397L125 412V545L98 569L107 590V704L1200 980Z" fill="#02040b" stroke="#142037" />
        <Path d="M-400 270Q0 405 400 270M-160 371Q0 413 160 371M-120 407Q0 443 120 407" stroke="#01030a" strokeWidth="1.5" fill="none" />
        <Path d="M-56 587V489L-63 485L-14 459V418Q-14 402 0 399Q14 402 14 418V459L63 485L56 489V587Z" fill="#020610" stroke="#131d32" />
        <Circle cx={0} cy={436} r={10} fill="#0b1425" stroke="#19253c" />
      </Svg>
    </View>
  );
}
