import React from 'react';
import { View, type ViewProps } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { skeletonFill } from '../../libs/skeleton-fill';

/** A quiet placeholder wash that follows the active theme's colour. */
export default function SkeletonBlock({ style, className, ...props }: ViewProps) {
  const { isMinimal, isLight, skin, accent } = useAppTheme();
  const fill = skeletonFill({ isLight, isMinimal, skin, accent });
  return <View {...props} accessible={false} className={className} style={[!className && { borderRadius: skin?.square || isMinimal ? 0 : 4 }, style, { backgroundColor: fill }]} />;
}
