import React from 'react';
import { act, create } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeMode, baseChoice, withTone } from '../../components/Settings/ThemePicker';
import { effectiveTheme, getThemeColors, isLightChoice, type AppThemeName } from '../../theme/colors';
import { profileAvatarRadius } from '../../libs/avatar-shape';
import { getAppPrefs, setAppPref } from '../../hooks/useAppPrefs';

jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'Button', Platform: { OS: 'ios' },
}));
jest.mock('nativewind/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('../../components/ui/FadeEdgeRow', () => ({ FadeEdgeRow: 'FadeEdgeRow' }));
jest.mock('expo-asset', () => ({ Asset: {} }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../libs/defaultChain', () => ({
  getDefaultChainId: () => 1, loadDefaultChains: jest.fn(), subscribeDefaultChain: jest.fn(),
}));
jest.mock('../../libs/minimalBootGuard', () => ({ claimMinimalLaunch: () => true }));
jest.mock('../../libs/bootReveal', () => ({ bootRevealed: true }));
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => {
    const prefs = jest.requireActual('../../hooks/useAppPrefs');
    return { themeChoice: prefs.getAppPrefs().theme, setTheme: (value: string) => prefs.setAppPref('theme', value) };
  },
}));

it('restores the saved tone and switches inside Immersive without changing layout', async () => {
  await AsyncStorage.setItem('dehub.theme', 'immersive-light');
  expect(getAppPrefs().theme).toBe('system');
  await Promise.resolve();
  expect(getAppPrefs().theme).toBe('immersive-light');
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<ThemeMode />); });
  const buttons = () => tree.root.findAllByType('Button' as any);
  expect(buttons()[1].props.accessibilityState.selected).toBe(true);
  for (const index of [0, 1]) {
    act(() => { buttons()[index].props.onPress(); });
    act(() => { tree.update(<ThemeMode />); });
    const choice = getAppPrefs().theme;
    expect(await AsyncStorage.getItem('dehub.theme')).toBe(choice);
    expect(buttons()[index].props.accessibilityState.selected).toBe(true);
    expect(isLightChoice(choice)).toBe(index === 1);
    expect(effectiveTheme(choice)).toBe('immersive');
    expect(profileAvatarRadius(choice, 48)).toBe(24);
  }
  act(() => tree.unmount());
  setAppPref('theme', 'system');
});

it.each(['system', 'minimal', 'scroller', 'immersive'] as AppThemeName[])('round trips %s through its own pair', base => {
  const light = withTone(base, true);
  expect(baseChoice(light)).toBe(base);
  expect(effectiveTheme(light)).toBe(base);
  expect(getThemeColors(light).background).toBe('#FFFFFF');
  expect(withTone(base, false)).toBe(base);
});
