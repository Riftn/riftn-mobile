import React, { memo } from 'react';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { useOptionalIsLight, useOptionalThemeName } from '../../context/ThemeContext';

/**
 * The heart that flies up a live: flat #ff2d55 with a soft glow behind it in
 * the theme's colour,
 * the same drawing web uses (the emoji heart differs per phone and goes soft
 * when scaled). The glow is part of the drawing, not a shadow, so the climb
 * only moves one texture.
 */
export const LIVE_HEART_COLOR = '#ff2d55';
export const LIVE_HEART_PATH =
  'M12 21.2c-.3 0-.6-.1-.8-.3C7.1 17.4 2.5 13.6 2.5 8.9 2.5 6 4.7 3.8 7.4 3.8c1.9 0 3.5 1 4.6 2.6 1.1-1.6 2.7-2.6 4.6-2.6 2.7 0 4.9 2.2 4.9 5.1 0 4.7-4.6 8.5-8.7 12-.2.2-.5.3-.8.3z';

/** The glow takes the theme's colour, the same as web. Red where a theme sets none. */
export function liveHeartGlow(theme: string | null, light: boolean): string {
  if (theme === 'hazy') return '#a391fc';
  if (theme === 'osaka') return '#ff6fb1';
  if (theme === 'system' && !light) return '#ffffff';
  return LIVE_HEART_COLOR;
}

export const LiveHeartGlyph = memo(({ size }: { size: number }) => {
  const box = size * 1.56;
  const glow = liveHeartGlow(useOptionalThemeName(), useOptionalIsLight());
  return (
    <Svg width={box} height={box} viewBox="-6.7 -6.7 37.4 37.4" testID="live-heart">
      <Defs>
        <RadialGradient id="liveHeartGlow" cx="12" cy="12" r="18.7" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={glow} stopOpacity={0.42} />
          <Stop offset="0.45" stopColor={glow} stopOpacity={0.14} />
          <Stop offset="0.7" stopColor={glow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx="12" cy="12" r="18.7" fill="url(#liveHeartGlow)" />
      <Path d={LIVE_HEART_PATH} fill={LIVE_HEART_COLOR} />
    </Svg>
  );
});
