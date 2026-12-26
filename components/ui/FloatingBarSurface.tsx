import React from 'react';
import { useAppTheme } from '../../context/ThemeContext';

/**
 * Put first inside a floating bar or small menu that brings its own dark fill
 * (mini players, the assistant's menu). On the picture themes it lays the
 * theme's own sheet material over that fill, which looked like a piece of
 * another theme. Elsewhere the bar keeps its fill. Glass has its own cards.
 */
export default function FloatingBarSurface({ radius }: { radius: number }) {
  const { skin, theme } = useAppTheme();
  if (!skin || theme === 'glass') return null;
  // Required here, as the drawers do: these bars load with the app, the glass need not.
  const ThemeSurface = require('./ThemeSurface').default;
  return <ThemeSurface radius={radius} />;
}
