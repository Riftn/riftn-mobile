import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import ChromeSurface from './ChromeSurface';
import { SheetFrost } from '../theme/CardFrost';

/**
 * Legible theme material shared by drawers, pickers, and floating panels.
 * `material={false}` keeps only the solid page colour (bars that sit flush
 * with the page, like the DM composer, as on phone web).
 */
export default function ThemeSurface({ radius = 0, material = true }: { radius?: number; material?: boolean }) {
  const { colors, skin, theme } = useAppTheme();
  if ((theme === 'scroller' || theme === 'immersive') && material) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.card, borderRadius: radius }]} />;
  }
  // A frosted theme (Winter) keeps its flush bars in the cards' frost instead
  // of a solid page-colour slab over its sky.
  if (!material && skin?.pillTint) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin.pillTint, borderRadius: radius, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: String(skin.card.borderTopColor ?? 'rgba(255,255,255,0.18)') }]} />;
  }
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin?.page ?? colors?.background ?? '#010305', borderRadius: radius, overflow: 'hidden' }]}>
    {material ? <SheetFrost /> : null}
    {material ? <ChromeSurface radius={radius} /> : null}
  </View>;
}
