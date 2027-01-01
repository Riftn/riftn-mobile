import React, { useId } from "react";
import Svg, { Circle, ClipPath, Defs, Image as SvgImage, LinearGradient, Stop } from "react-native-svg";

/**
 * A small record, for a song without a cover, with the artist's picture on its label.
 * Drawn, so it stays round in the themes that square every corner.
 */
export const SongRecord: React.FC<{ size: number; label?: string }> = ({ size, label }) => {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72">
      <Defs>
        <LinearGradient id={`d${id}`} x1="0.1" y1="0" x2="0.9" y2="1">
          <Stop offset="0" stopColor="#3c3c42" />
          <Stop offset="0.36" stopColor="#141416" />
          <Stop offset="0.62" stopColor="#141416" />
          <Stop offset="1" stopColor="#34343a" />
        </LinearGradient>
        <ClipPath id={`c${id}`}><Circle cx={36} cy={36} r={12.5} /></ClipPath>
      </Defs>
      <Circle cx={36} cy={36} r={36} fill={`url(#d${id})`} />
      {[30, 24.5, 19.5].map((r) => (
        <Circle key={r} cx={36} cy={36} r={r} fill="none" stroke="#ffffff" strokeOpacity={0.22} strokeWidth={0.4} />
      ))}
      <Circle cx={36} cy={36} r={13.5} fill="#ecebe6" stroke="#0c0c0e" strokeWidth={1.5} />
      {!!label && (
        <SvgImage href={{ uri: label }} x={23.5} y={23.5} width={25} height={25} preserveAspectRatio="xMidYMid slice" clipPath={`url(#c${id})`} />
      )}
    </Svg>
  );
};
