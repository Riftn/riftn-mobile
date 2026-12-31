import type { TextStyle } from 'react-native';
import { useAppTheme } from '../context/ThemeContext';

const ON_SCENE: TextStyle = {
  color: '#FFFFFF',
  textShadowColor: 'rgba(0,0,0,0.85)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 5,
};

/** Style for a heading that sits straight on a theme's scenery, with no box behind it. */
export function useSceneText(): TextStyle | undefined {
  const { theme, skin } = useAppTheme();
  return skin?.backdrop && !theme.startsWith('scroller') ? ON_SCENE : undefined;
}
