import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

// A still first frame, even offline. The street owns the only power-up clock.
const stars = Array.from({ length: 3 }, (_, layer) => {
  let seed = 193 + layer;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return Array.from({ length: 390 - layer * 150 }, () =>
    `M${Math.round(next() * 2400 - 1200)} ${Math.round(next() * 490)}h.1`
  ).join("");
});

export function Moonlight() {
  const { width, height } = useWindowDimensions();
  // Measure from the centre in thousandths of screen height, like the sky in the street.
  const span = 1000 * width / Math.max(height, 1);
  const tall = span <= 850;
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
          <RadialGradient id="disc" cx="70%" cy="65%" r="74%">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset=".7" stopColor="#cedbee" />
            <Stop offset="1" stopColor="#7b88a1" />
          </RadialGradient>
        </Defs>
        <Rect x={-span / 2} width={span} height={1000} fill="url(#midnight)" />
        {stars.map((d, i) => <Path key={i} d={d} stroke="#d6e5ff" strokeLinecap="round" strokeWidth={i + 1} opacity={.32 + i * .24} />)}
        <Circle cx={x} cy={y} r={r * 5} fill="url(#haze)" />
        <Circle cx={x} cy={y} r={r} fill="url(#disc)" stroke="#dce8ff" />
        <Circle cx={x - r * .34} cy={y - r * .2} r={r * .34} fill="#77829c" opacity=".3" />
        <Circle cx={x + r * .28} cy={y - r * .38} r={r * .23} fill="#79879b" opacity=".34" />
        <Path d="M-1200 200L-108 346V620L-1200 980ZM1200 200L108 346V620L1200 980Z" fill="#02040b" />
      </Svg>
    </View>
  );
}
