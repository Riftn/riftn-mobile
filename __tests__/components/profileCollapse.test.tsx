import React from 'react';
import { act, create } from 'react-test-renderer';
import CollapsingProfileHeader from '../../components/Profile/CollapsingProfileHeader';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Pressable: 'Pressable', View: 'View', Text: 'Text', StyleSheet: { create: (x: unknown) => x } }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ScreenHeader', () => 'Back');
let mockTheme = 'system';
let mockLight = false;
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: null, theme: mockTheme, isLight: mockLight }) }));
let mockReaction: (() => void) | undefined;
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'AnimatedView' },
  useAnimatedStyle: () => ({}),
  runOnJS: (fn: unknown) => fn,
  useAnimatedReaction: (prepare: () => boolean, react: (next: boolean, previous: boolean | null) => void) => {
    mockReaction = () => react(prepare(), null);
  },
}));

it('keeps the custom menu icon inside the Scroller profile button', () => {
  mockTheme = 'scroller';
  const position = { value: 0 } as any;
  let tree!: ReturnType<typeof create>;
  try {
    act(() => { tree = create(<CollapsingProfileHeader scrollY={position} tabsPinned={{ value: false } as any}
      identityBottom={position} actionsBottom={position} />); });
    const button = tree.root.findByType('Pressable' as any);
    expect(button.props.accessibilityLabel).toBe('profileDrawer.profileMenu');
    expect(button.findByType('Icon' as any).props).toMatchObject({ name: 'Menu', size: 24 });
  } finally {
    mockTheme = 'system';
    act(() => tree?.unmount());
  }
});

it('shows only a floating Back until the tabs pin, with no compact name or Follow bar', () => {
  const onBackPress = jest.fn();
  const props = { scrollY: { value: 200 } as any, identityBottom: { value: 230 } as any, actionsBottom: { value: 190 } as any, tabsPinned: { value: false } as any, name: 'Creator', handle: '@creator', showFollow: true, onBackPress };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<CollapsingProfileHeader {...props} />); mockReaction?.(); });
  act(() => tree.root.findByType('Back' as any).props.onBackPress());
  expect(onBackPress).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByType('Text' as any)).toHaveLength(0);
  expect(JSON.stringify(tree.toJSON())).not.toContain('Creator');
  act(() => { props.tabsPinned.value = true; mockReaction?.(); });
  expect(tree.toJSON()).toMatchObject({ props: { pointerEvents: 'none', accessibilityElementsHidden: true } });
  act(() => tree.unmount());
});

it.each([
  [true, 'rgba(10,10,12,0.55)'],
  [false, 'rgba(0,0,0,0.22)'],
] as const)('uses the Scroller profile cover scrim for isLight=%s', (light, fill) => {
  mockTheme = 'scroller';
  mockLight = light;
  const position = { value: 0 } as any;
  let tree!: ReturnType<typeof create>;
  try {
    act(() => { tree = create(<CollapsingProfileHeader scrollY={position} tabsPinned={{ value: false } as any}
      identityBottom={position} actionsBottom={position} />); });
    const scrim = tree.root.findByType('Back' as any).parent!.findByProps({ pointerEvents: 'none' });
    const style = Object.assign({}, ...scrim.props.style);
    expect(style).toMatchObject({ backgroundColor: fill, borderRadius: 18, borderWidth: 0 });
  } finally {
    mockTheme = 'system';
    mockLight = false;
    act(() => tree?.unmount());
  }
});
