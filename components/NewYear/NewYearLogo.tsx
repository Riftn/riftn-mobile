import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useAppTheme } from '../../context/ThemeContext';
import { optionalSkia } from '../../libs/skia';
import { visualActivity } from '../../libs/visualActivity';

const Fireworks = optionalSkia(() => require('./FireworksCanvas') as typeof import('./FireworksCanvas'));
const FIRST_MS = 2500;
const EVERY_MS = 24_000;
const SHOW_MS = 4400;

/** Now and then the logo's bar lifts off and bursts; in between it is the plain picture. */
export default function NewYearLogo({ width, height, tint, children }: { width: number; height: number; tint: string; children: React.ReactNode }) {
  const { theme, themeChoice, isLight } = useAppTheme();
  const reduced = useReducedMotion();
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!Fireworks || reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    const start = () => {
      if (visualActivity.isVisualActive()) setPlaying(true);
      timer = setTimeout(end, SHOW_MS);
    };
    const end = () => {
      setPlaying(false);
      timer = setTimeout(start, EVERY_MS - SHOW_MS);
    };
    timer = setTimeout(start, FIRST_MS);
    return () => { clearTimeout(timer); setPlaying(false); };
  }, [reduced]);
  return <>
    <View style={{ opacity: playing ? 0 : 1 }}>{children}</View>
    {playing && Fireworks && <Fireworks.LogoShow choice={themeChoice} theme={theme} light={isLight} width={width} height={height}
      wide={width > height * 2} tight={width < height} tint={tint} />}
  </>;
}
