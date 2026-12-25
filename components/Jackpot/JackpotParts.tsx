/** Shared by the Jackpot screen and its page in the Stories viewer. */
import React, { useEffect, useId, useState } from "react";
import Svg, { Circle, Defs, LinearGradient as BrassGradient, Path, RadialGradient, Stop } from "react-native-svg";

export function useCountdown(drawAt: string | undefined, offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [offset]);
  const left = Math.max(0, (drawAt ? new Date(drawAt).getTime() : 0) - now);
  const s = Math.floor(left / 1000);
  return { left, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

export function GlassBauble({ gold, index }: { gold: boolean; index: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [light, enamel, shade] = gold
    ? ["#fff3af", "#ffba32", "#93430d"]
    : [
        ["#ff9399", "#e82343", "#750821"],
        ["#a6ffef", "#02bda8", "#005452"],
        ["#c7e9ff", "#448efd", "#153590"],
      ][index % 3];
  return (
    <Svg viewBox="0 -32 100 132" pointerEvents="none" width="100%" height="132%" style={{ position: "absolute", left: 0, top: "-32%" }}>
      <Defs>
        <BrassGradient id={`brass${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor="#98521b" />
          <Stop offset="0.35" stopColor="#fff8b6" />
          <Stop offset="0.65" stopColor="#d08824" />
          <Stop offset="1" stopColor="#ffe99c" />
        </BrassGradient>
        <RadialGradient id={`glass${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.48" stopColor={shade} stopOpacity="0" />
          <Stop offset="0.76" stopColor={shade} stopOpacity="0.16" />
          <Stop offset="0.87" stopColor={enamel} stopOpacity="0.86" />
          <Stop offset="0.94" stopColor={light} />
          <Stop offset="1" stopColor={shade} />
        </RadialGradient>
      </Defs>
      <Path d="M50 -32 V-25" stroke="#ffd476" strokeWidth="2" />
      <Circle cx="50" cy="-18" r="8" fill="none" stroke={`url(#brass${id})`} strokeWidth="3.5" />
      <Path d="M38 -12 Q50 -15 62 -12 L66 4 Q61 10 56 5 Q50 11 44 5 Q39 10 34 4 Z" fill={`url(#brass${id})`} stroke="#a26721" strokeWidth="1.5" />
      <Path d="M41 -9 L40 2 M48 -9 V2 M55 -9 V2 M61 -9 L62 2" stroke="#8e4a14" strokeOpacity="0.6" strokeWidth="2" />
      <Circle cx="50" cy="50" r="50" fill={`url(#glass${id})`} />
      <Path d="M10 46 Q16 10 52 9 Q29 18 24 33 Z" fill="#ffffff" fillOpacity="0.45" />
      <Path d="M18 29 Q24 18 36 15" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
      <Circle cx="15" cy="38" r="3" fill="#ffffff" />
      <Path d="M51 92 Q79 90 89 62 Q83 84 70 88 Z" fill={light} fillOpacity="0.95" />
      <Path d="M73 80 Q81 75 84 68" fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="2.5" strokeLinecap="round" />
    </Svg>
  );
}
