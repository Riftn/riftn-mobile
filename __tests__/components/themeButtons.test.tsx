import React from 'react';
import { render } from '@testing-library/react-native';
import PrimaryButton from '../../components/ui/PrimaryButton';
import AccentButtonGradient from '../../components/ui/AccentButtonGradient';
import GlassIndicator from '../../components/ui/GlassIndicator';
import ChromeSurface from '../../components/ui/ChromeSurface';
import { APP_THEMES, type AppThemeName } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';

let mockTheme: AppThemeName = 'system';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => {
    const base = jest.requireActual('../../theme/skins').getThemeSkin(mockTheme);
    const colour = jest.requireActual('../../theme/themeColor');
    const accent = colour.themeAccent(mockTheme, {}, []);
    return { theme: mockTheme, themeChoice: mockTheme, skin: base && colour.tintSkin(base, accent), isMinimal: mockTheme === 'minimal', accent };
  },
}));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', TouchableOpacity: 'TouchableOpacity',
  // ChromeSurface now reaches @react-navigation/native through FrostedBackdrop,
  // whose theme fonts call Platform.select while the module loads.
  Platform: { OS: 'android', select: (spec: Record<string, unknown>) => spec.android ?? spec.native ?? spec.default },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: { position: 'absolute' } },
}));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
jest.mock('react-native-reanimated', () => {
  const fade = { duration: () => fade };
  return { __esModule: true, default: { View: 'AnimatedView' }, FadeIn: fade, FadeOut: fade, makeMutable: (value: unknown) => ({ value }) };
});

function skinFor(theme: AppThemeName) {
  const base = getThemeSkin(theme);
  return base && tintSkin(base, themeAccent(theme, {}, []));
}

function flatten(style: any): Record<string, unknown> {
  return Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style ?? {};
}

it.each(APP_THEMES)('%s uses its own chrome on primary actions', (theme) => {
  mockTheme = theme;
  const view = render(<PrimaryButton title="Continue" />);
  const skin = skinFor(theme);
  if (skin) {
    expect(view.UNSAFE_queryByType('LinearGradient' as any)).toBeNull();
    const fill = view.UNSAFE_getByType('View' as any);
    expect(flatten(fill.props.style)).toMatchObject(
      theme === 'scroller' ? { ...skin.centre, borderRadius: 22, borderWidth: 0 }
        : { ...skin.centre, borderRadius: Math.min(10, Number(skin.centre.borderRadius)) },
    );
    expect(flatten(view.UNSAFE_getByType('Text' as any).props.style).color).toBe(skin.centreIcon);
  } else if (theme === 'immersive') {
    expect(view.UNSAFE_queryByType('LinearGradient' as any)).toBeNull();
    expect(flatten(view.UNSAFE_getByType('View' as any).props.style)).toMatchObject({ backgroundColor: '#383838' });
  } else if (theme === 'minimal') {
    expect(view.UNSAFE_queryByType('LinearGradient' as any)).toBeNull();
    expect(flatten(view.UNSAFE_getByType('View' as any).props.style)).toMatchObject({ backgroundColor: '#000', borderRadius: 0 });
  } else if (theme !== 'system') {
    expect(view.UNSAFE_getByType('LinearGradient' as any)).toBeTruthy();
  } else {
    expect(view.UNSAFE_queryByType('LinearGradient' as any)).toBeNull();
    expect(flatten(view.UNSAFE_getByType('View' as any).props.style)).toMatchObject({ backgroundColor: '#FFFFFF' });
    expect(flatten(view.UNSAFE_getByType('Text' as any).props.style).color).toBe('#0B0B0C');
  }
});

it('replaces the previous material when the theme changes', () => {
  mockTheme = 'hazy';
  const view = render(<AccentButtonGradient style={{ backgroundColor: 'silver' }}>Action</AccentButtonGradient>);
  expect(flatten(view.UNSAFE_getByType('View' as any).props.style)).toMatchObject({ ...skinFor('hazy')!.centre, borderRadius: 10 });
  mockTheme = 'jungle';
  view.rerender(<AccentButtonGradient style={{ backgroundColor: 'silver' }}>Action</AccentButtonGradient>);
  expect(flatten(view.UNSAFE_getByType('View' as any).props.style)).toMatchObject({ ...skinFor('jungle')!.centre, borderRadius: 10 });
});

it.each(APP_THEMES.filter(theme => !!getThemeSkin(theme)))('%s has no System gradient on icon controls or surrounding chrome', (theme) => {
  mockTheme = theme;
  const view = render(<><GlassIndicator /><ChromeSurface radius={15} tinted /></>);
  const skin = skinFor(theme)!;
  expect(view.UNSAFE_queryByType('LinearGradient' as any)).toBeNull();
  expect(skin.centre.backgroundColor).toBe(theme === 'scroller' || theme === 'scroller-light' ? '#FFFFFF' : skin.card.backgroundColor);
  expect(skin.centre.borderColor).toBe(skin.card.borderColor);
  expect(view.UNSAFE_queryByType('BlurView' as any)).toBeNull();
});

it('keeps the solid key and dims only its fill while it cannot be pressed', () => {
  mockTheme = 'system';
  const Key = 'TouchableOpacity' as any;
  const at = (disabled: boolean) => {
    const view = render(<AccentButtonGradient inked><Key disabled={disabled} style={{ opacity: disabled ? 0.4 : 1 }} /></AccentButtonGradient>);
    return { fill: flatten(view.UNSAFE_getByType('View' as any).props.style), key: flatten(view.UNSAFE_getByType(Key).props.style) };
  };
  expect(at(false).fill.backgroundColor).toBe('#FFFFFF');
  expect(at(true).fill.backgroundColor).toBe('rgba(255,255,255,0.5)');
  expect(at(true).key.opacity).toBe(1);
});
