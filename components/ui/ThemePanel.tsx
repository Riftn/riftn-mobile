import React from 'react';
import { View, StyleSheet, type ViewProps, type ViewStyle } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { CardFrost, useCardFrost, type FrostPlacer } from '../theme/CardFrost';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { OnPaneContext } from '../page/openPage';
import { MINIMAL_HAIRLINE } from '../../theme/minimal';

/** The theme's card fill and edge, for a field or button that sits straight on
 *  the page. A faint white fill disappears over a painted backdrop (Winter).
 *  Undefined on System, which keeps its own look. */
export function useThemePanelMaterial(): ViewStyle | undefined {
  const { skin, isMinimal, isLight } = useAppTheme();
  return skin ? {
    backgroundColor: skin.card.backgroundColor,
    borderWidth: skin.card.borderWidth,
    borderColor: skin.card.borderColor,
    borderTopColor: skin.card.borderTopColor,
  } : isMinimal ? { backgroundColor: isLight ? LIGHT_PAGE_FILL : '#000', borderColor: MINIMAL_HAIRLINE } : undefined;
}

/**
 * A named card/picker surface; content colours and media retain their own fills.
 * `frost` (or its corner radius, when a class sets it) is for a panel that sits straight on a page: the
 * wallpaper behind it is blurred like behind a feed card. Not in a sheet, which
 * has its own glass.
 */
const ThemePanel = React.forwardRef<View, ViewProps & { solid?: boolean; frost?: boolean | number }>(({ children, style, solid, frost, onLayout, ...props }, ref) => {
  const place = React.useRef<FrostPlacer>(null);
  const frostUp = useCardFrost();
  const onPane = React.useContext(OnPaneContext);
  const { skin } = useAppTheme();
  const material = useThemePanelMaterial();
  const Surface = solid && skin ? require('./ThemeSurface').default : null;
  const geometry = Surface ? StyleSheet.flatten(style) : undefined;
  const frosted = !!frost && !onPane && !solid && frostUp && !!skin;
  return <View ref={ref} {...props} onLayout={frosted ? (e) => { place.current?.place(); onLayout?.(e); } : onLayout} style={[style, material, frosted && { backgroundColor: 'transparent' }, solid && skin ? {
    backgroundColor: skin.page,
    overflow: 'hidden',
    // Theme surfaces use their inset border as the edge. Avoid native drop
    // shadows that can be clipped by the rounded panel boundary and read as a
    // straight seam against the canvas.
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  } : undefined]}>
    {frosted ? <CardFrost page placer={place} radius={typeof frost === 'number' ? frost : Number(StyleSheet.flatten(style)?.borderRadius ?? 12)} tint={skin.card.backgroundColor} /> : null}
    {Surface ? <Surface radius={typeof geometry?.borderRadius === 'number' ? geometry.borderRadius : 0} /> : null}
    {skin ? <OnPaneContext.Provider value>{children}</OnPaneContext.Provider> : children}
  </View>;
});

export default ThemePanel;
