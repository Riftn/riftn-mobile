import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { APP_THEMES, LIGHT_PAGE_FILL, type AppThemeName } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';

let mockTheme: AppThemeName = 'system';
jest.mock('../../components/theme/CardFrost', () => ({ CardFrost: () => null, useCardFrost: () => false }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: any) => Array.isArray(style) ? Object.assign({}, ...style) : style, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'AnimatedView' },
  Easing: { bezier: () => () => 0 },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (read: () => unknown) => read(),
  withTiming: (value: number) => value,
}));
jest.mock('../../components/ui/FeedPillSurface', () => ({ FEED_PILL_RADIUS: 12, FeedPillIndicator: () => null }));
jest.mock('../../components/ui/FadeEdgeRow', () => ({ FadeEdgeRow: 'ScrollView' }));
jest.mock('../../components/ui/ThemeSurface', () => ({ __esModule: true, default: 'ThemeSurface' }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => {
  const palette = jest.requireActual('../../theme/colors');
  const base = jest.requireActual('../../theme/skins').getThemeSkin(mockTheme);
  const colour = jest.requireActual('../../theme/themeColor');
  const accent = colour.themeAccent(mockTheme, {}, []);
  const theme = palette.effectiveTheme(mockTheme);
  const isLight = palette.isLightChoice(mockTheme);
  return {
    theme, themeChoice: mockTheme, isLight, skin: base && colour.tintSkin(base, accent),
    accent, isMinimal: theme === 'minimal', colors: palette.getThemeColors(isLight ? 'system' : mockTheme),
  };
} }));

import { KitButton, PageSection, PageTabs, ScenePane, usePageTop } from '../../components/page/PageKit';
import { PageHeaderContext } from '../../components/page/PageHeaderContext';
import LiquidGlass from '../../components/ui/LiquidGlass';
import ThemePanel from '../../components/ui/ThemePanel';
const flatten = (style: any): any => Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style ?? {};
const skinFor = (theme: AppThemeName) => {
  const base = getThemeSkin(theme);
  return base && tintSkin(base, themeAccent(theme, {}, []));
};

it.each(APP_THEMES)('%s header tabs sit in the pill row like the home tabs and keep selection working', theme => {
  mockTheme = theme;
  const change = jest.fn();
  let tree!: ReactTestRenderer;
  const tabs = [{ id: 'browse', label: 'Browse' }, { id: 'sell', label: 'Sell' }];
  act(() => { tree = create(<PageHeaderContext.Provider value><PageTabs<string> value="browse" onChange={change} tabs={tabs} /></PageHeaderContext.Provider>); });
  const strip = tree.root.findByType('ScrollView' as any);
  // The home pill's 36pt row (same as phone web), no chip fills: the glass tile marks the lit tab.
  // Scroller gives the tabs a 44pt row of their own under the title.
  expect(flatten(strip.props.style)).toMatchObject({ height: theme.startsWith('scroller') ? 44 : 36 });
  const texts = tree.root.findAllByType('Text' as any).map((node) => node.props.children);
  expect(texts).toEqual(['Browse', 'Sell']);
  const chips = tree.root.findAllByType('Pressable' as any);
  expect(chips[0].props.accessibilityState.selected).toBe(true);
  act(() => chips[1].props.onPress());
  expect(change).toHaveBeenCalledWith('sell');
  act(() => tree.update(<PageTabs<string> value="browse" onChange={change} tabs={tabs} />));
  expect(tree.root.findByType('ScrollView' as any).props.style).toBeUndefined();
  act(() => tree.unmount());
});

it.each(APP_THEMES)('%s keeps page sections flat or in the theme material', theme => {
  // Colourful runs as System (ThemeContext `theme`), so its sections are System's.
  mockTheme = theme === 'colourful' ? 'system' : theme;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<PageSection style={{ backgroundColor: '#333333', borderRadius: 28, marginHorizontal: 22 }}>Content</PageSection>); });
  const frame = flatten(tree.root.findByType('View' as any).props.style);
  if (!skinFor(theme)) expect(frame).toMatchObject({ backgroundColor: 'transparent', borderRadius: 0, marginHorizontal: 0, borderBottomWidth: 1 });
  else expect(frame.backgroundColor).toBe(skinFor(theme)!.card.backgroundColor);
  act(() => tree.unmount());
});

it.each(APP_THEMES)('%s keeps primary and quiet button material separate from selected tab colour', theme => {
  mockTheme = theme;
  for (const variant of ['primary', 'quiet'] as const) {
    const press = jest.fn();
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<KitButton label="Continue" variant={variant} onPress={press} />); });
    const frame = flatten(tree.root.findByType('View' as any).props.style);
    const skin = skinFor(theme);
    if (theme === 'scroller' || theme === 'scroller-light') {
      expect(frame.minHeight).toBe(44);
      expect(frame.backgroundColor).toBe(variant === 'quiet' ? '#262628' : skin!.centre.backgroundColor);
      const label = flatten(tree.root.findByType('Text' as any).props.style);
      expect(label.color).toBe(variant === 'quiet' ? '#FFFFFF' : '#000000');
    } else if (skin) expect(frame.backgroundColor).toBe(skin.centre.backgroundColor);
    else if (variant === 'primary') expect(frame.backgroundColor).toBe('#FFFFFF');
    act(() => tree.root.findByType('Pressable' as any).props.onPress());
    expect(press).toHaveBeenCalledTimes(1);
    act(() => tree.update(<KitButton label="Continue" variant={variant} disabled />));
    expect(tree.root.findByType('Pressable' as any).props.disabled).toBe(true);
    expect(tree.root.findByType('Pressable' as any).props.accessibilityState.disabled).toBe(true);
    act(() => tree.unmount());
  }
});

it.each(APP_THEMES)('%s raised panels keep the active material instead of System grey', theme => {
  mockTheme = theme;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<LiquidGlass><span /></LiquidGlass>); });
  const fills = tree.root.findAllByType('View' as any).map(node => flatten(node.props.style));
  const skin = skinFor(theme);
  if (skin) expect(fills.some(style => style.backgroundColor === skin.card.backgroundColor)).toBe(true);
  else if (theme === 'minimal-light') expect(fills.some(style => style.backgroundColor === LIGHT_PAGE_FILL)).toBe(true);
  else if (theme === 'minimal') expect(fills.some(style => style.backgroundColor === '#000')).toBe(true);
  expect(tree.root.findAllByType('span')).toHaveLength(1);
  act(() => tree.unmount());
});

it.each(APP_THEMES)('%s themed panels preserve geometry, content, and layout handlers', theme => {
  mockTheme = theme;
  const layout = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ThemePanel onLayout={layout} style={{ backgroundColor: '#18181B', borderRadius: 20, padding: 24, maxHeight: '70%' }}><span /></ThemePanel>); });
  const frame = tree.root.findByType('View' as any);
  expect(flatten(frame.props.style)).toMatchObject({ borderRadius: 20, padding: 24, maxHeight: '70%' });
  const skin = skinFor(theme);
  expect(flatten(frame.props.style).backgroundColor).toBe(skin ? skin.card.backgroundColor
    : theme === 'minimal-light' ? LIGHT_PAGE_FILL : theme === 'minimal' ? '#000' : '#18181B');
  act(() => frame.props.onLayout({ nativeEvent: { layout: { height: 120 } } }));
  expect(layout).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByType('span')).toHaveLength(1);
  act(() => tree.unmount());
});

it('keeps a floating canvas-theme panel opaque and retains its corner', () => {
  mockTheme = 'hazy';
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ThemePanel solid style={{ borderRadius: 20, padding: 24 }}><span /></ThemePanel>); });
  const frame = flatten(tree.root.findByType('View' as any).props.style);
  expect(frame.backgroundColor).toBe(skinFor('hazy')!.page);
  expect(frame.overflow).toBe('hidden');
  expect(tree.root.findByType('ThemeSurface' as any).props.radius).toBe(20);
  act(() => tree.unmount());
});

describe('the room inside and above the glass panes', () => {
  /** Every padding under the words of what is drawn. */
  const lowest = (node: React.ReactElement) => {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(node); });
    const found = tree.root.findAll((item) => typeof item.type === 'string' && flatten(item.props.style).paddingBottom !== undefined)
      .map((item) => flatten(item.props.style).paddingBottom);
    act(() => tree.unmount());
    return found;
  };
  const Top = ({ open }: { open: number }) => <span>{usePageTop(open)}</span>;
  const top = (open: number) => {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<Top open={open} />); });
    const value = tree.root.findByType('span').props.children;
    act(() => tree.unmount());
    return value;
  };

  it('takes its own bottom room back where the rows bring theirs', () => {
    mockTheme = 'jungle';
    expect(lowest(<PageSection rows title="How"><span /></PageSection>)).toContain(4);
    expect(lowest(<PageSection title="How"><span /></PageSection>)).not.toContain(4);
    expect(lowest(<ScenePane rows><span /></ScenePane>)).toContain(4);
  });

  it('leaves the open page as it was', () => {
    mockTheme = 'system';
    expect(lowest(<PageSection rows title="How"><span /></PageSection>)).toEqual(lowest(<PageSection title="How"><span /></PageSection>));
    expect(top(16)).toBe(16);
  });

  it('starts every page over a scene the same distance under its title', () => {
    mockTheme = 'jungle';
    expect([top(0), top(8), top(16)]).toEqual([4, 4, 4]);
  });
});

it('starts loose tabs on dark Legacy where the rows do, on one line and wrapped', () => {
  mockTheme = 'system';
  const { OnPageContext } = require('../../components/page/openPage');
  const tabs = [{ id: 'a', label: 'Received' }, { id: 'b', label: 'Paid out' }];
  let tree!: ReactTestRenderer;
  const show = (wrap: boolean) => <OnPageContext.Provider value><PageTabs<string> wrap={wrap} value="a" onChange={() => {}} tabs={tabs} /></OnPageContext.Provider>;
  act(() => { tree = create(show(false)); });
  const row = flatten(tree.root.findByType('ScrollView' as any).props.contentContainerStyle);
  const [first, second] = tree.root.findAllByType('Pressable' as any).map(chip => flatten(chip.props.style({ pressed: false })));
  const pad = flatten(tree.root.findAllByType('Pressable' as any)[0].findByType('View' as any).props.style).paddingHorizontal;
  expect(row.paddingHorizontal + first.marginStart + pad).toBe(16);
  expect(second.marginStart).toBeUndefined();
  act(() => tree.update(show(true)));
  const wrapped = flatten(tree.root.findAllByType('View' as any)[0].props.style);
  expect(wrapped.paddingHorizontal + wrapped.marginStart + pad).toBe(16);
  expect(flatten(tree.root.findAllByType('Pressable' as any)[0].props.style({ pressed: false })).marginStart).toBeUndefined();
  act(() => tree.unmount());
});
