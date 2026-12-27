import React from 'react';
import { View, type ViewProps } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { skeletonFill } from '../../libs/skeleton-fill';

/**
 * A quiet placeholder wash that follows the active theme's colour. `area`: a
 * cover or a wall of photos, where the full wash would light up the wallpaper.
 */
export default function SkeletonBlock({ style, className, area, ...props }: ViewProps & { area?: boolean }) {
  const { isMinimal, isLight, skin, accent } = useAppTheme();
  const fill = skeletonFill({ isLight, isMinimal, skin, accent }, area && skin ? 'panel' : 'shape');
  return <View {...props} accessible={false} className={className} style={[!className && { borderRadius: skin?.square || isMinimal ? 0 : 4 }, style, { backgroundColor: fill }]} />;
}
