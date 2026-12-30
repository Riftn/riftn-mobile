import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import ChromeSurface from './ChromeSurface';
import { CardFrost, SheetFrost, useCardFrost } from '../theme/CardFrost';

/**
 * Legible theme material shared by drawers, pickers, and floating panels.
 * `material={false}` keeps only the solid page colour (bars that sit flush
 * with the page, like the DM composer, as on phone web).
 * `edge={false}`: no line on top, for a part that carries on from the bar above.
 * `page`: the back of a pop-up that is a whole page. The themes without scenery
 * give it the page's own colour, not the sheet's. A pop-up is drawn outside the
 * app's root, where a `bg-theme-background` class falls back to the dark theme.
 */
export default function ThemeSurface({ radius = 0, material = true, page = false, edge = true }: { radius?: number; material?: boolean; page?: boolean; edge?: boolean }) {
  const { colors, skin, theme, isLight, pageColors } = useAppTheme();
  const pictured = useCardFrost();
  if (page && !skin) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: isLight ? LIGHT_PAGE_FILL : pageColors.background }]} />;
  }
  if ((theme === 'scroller' || theme === 'immersive') && material) {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.card, borderRadius: radius }]} />;
  }
  // On a theme with scenery a flush bar is the cards' own glass, not a solid
  // slab over the sky. The list that scrolls under it stays out of sight.
  if (!material && skin?.pillTint) {
    const line = { borderRadius: radius, borderTopWidth: edge ? StyleSheet.hairlineWidth : 0, borderTopColor: String(skin.card.borderTopColor ?? 'rgba(255,255,255,0.18)') };
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, line, !pictured && { backgroundColor: skin.pillTint }]}>
      {pictured ? <CardFrost page radius={radius} tint={skin.pillTint} /> : null}
    </View>;
  }
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: skin?.page ?? colors?.background ?? '#010305', borderRadius: radius, overflow: 'hidden' }]}>
    {material ? <SheetFrost /> : null}
    {!material ? null : skin?.material === 'scene'
      ? <View style={[StyleSheet.absoluteFill, skin.card, { backgroundColor: 'transparent', borderRadius: skin.square ? 0 : radius }]} />
      : <ChromeSurface radius={radius} />}
  </View>;
}
