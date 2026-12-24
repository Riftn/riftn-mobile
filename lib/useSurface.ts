import type { ViewStyle } from 'react-native';
import { useTvTheme } from '../contexts/ThemeContext';
import { s } from '../config/theme';

/**
 * How a tile's surface looks in the current theme. Minimal squares every tile
 * off; Glass draws a thin lit rim, brighter along the top, like its panes on
 * the site and in the app. Everything else keeps the house rounded card.
 */
export function useSurface() {
  const { theme } = useTvTheme();
  return {
    corner: (r: number) => (theme.square ? 0 : r),
    rim: theme.rim
      ? ({ borderWidth: s(1), borderColor: theme.rim.color, borderTopColor: theme.rim.top } as ViewStyle)
      : theme.square
        ? ({ borderWidth: s(1), borderColor: 'rgba(255,255,255,0.12)' } as ViewStyle)
        : null,
  };
}
