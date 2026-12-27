import React from 'react';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { CROSS_GOLD, CROSS_PATH } from './christmasArtwork';

export default function ChristmasCross({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="408 35 122 178" accessible={false}>
      <Defs>
        <LinearGradient id="christmasGold" gradientUnits="userSpaceOnUse" x1={457} y1={35} x2={487} y2={212}>
          {CROSS_GOLD.map((color, i) => (
            <Stop key={color} offset={i / (CROSS_GOLD.length - 1)} stopColor={color} />
          ))}
        </LinearGradient>
      </Defs>
      <Path d={CROSS_PATH} fill="url(#christmasGold)" />
    </Svg>
  );
}
