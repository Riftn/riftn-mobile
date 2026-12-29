import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import SheetGlass, { SheetGlassFill } from '../../components/ui/SheetGlass';
import AccentButtonGradient from '../../components/ui/AccentButtonGradient';
import ThemeSurface from '../../components/ui/ThemeSurface';
import SheetBackdrop, { SHEET_BACKDROP_INTENSITY, useSheetBackdrop } from '../../components/ui/SheetBackdrop';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' }, View: 'View',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s, absoluteFill: { position: 'absolute' } },
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('../../components/ui/ChromeSurface', () => () => null);
jest.mock('../../components/theme/CardFrost', () => ({ SheetFrost: 'SheetFrost', CardFrost: 'CardFrost', useCardFrost: () => false }));
jest.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { createAnimatedComponent: (c: unknown) => c },
  Easing: { out: (e: unknown) => e, quad: 'quad' },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedProps: (fn: () => object) => fn(),
  withTiming: (to: number) => to,
}));
let mockSource: unknown = { current: {} };
let mockSurfaceActive = true;
jest.mock('../../components/ui/FrostedBackdrop', () => ({ useDrawerBlurSource: () => mockSource }));
jest.mock('../../libs/visualActivity', () => ({ useFeedSurfaceActive: () => mockSurfaceActive }));
let mockTheme = { isLight: false, isMinimal: false, skin: null as unknown };
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockTheme }));

const platform = jest.requireMock('react-native').Platform;
let tree: ReactTestRenderer;

function Probe({ active }: { active?: boolean }) {
  return <SheetBackdrop backdrop={useSheetBackdrop(active)} />;
}
const draw = (active?: boolean) => {
  act(() => { tree = create(<Probe active={active} />); });
  const blurs = tree.root.findAllByType('BlurView' as any);
  const scrim = tree.root.findAllByType('View' as any).at(-1)!.props.style[1].backgroundColor;
  return { blur: blurs[0]?.props, blurs: blurs.length, scrim };
};

beforeEach(() => {
  platform.OS = 'android';
  mockSource = { current: {} };
  mockSurfaceActive = true;
  mockTheme = { isLight: false, isMinimal: false, skin: null };
});
afterEach(() => act(() => tree?.unmount()));

it('blurs the feed on Android 12+ through the drawer source, under a light scrim', () => {
  const { blur, blurs, scrim } = draw();
  expect(blurs).toBe(1);
  expect(blur).toMatchObject({
    blurTarget: mockSource, blurMethod: 'dimezisBlurViewSdk31Plus', intensity: SHEET_BACKDROP_INTENSITY, tint: 'dark',
  });
  expect(scrim).toBe('rgba(0,0,0,0.3)');
  // The layer never takes the tap: the sheet's own press target dismisses.
  expect(tree.root.findAllByType('View' as any)[0].props.pointerEvents).toBe('none');
});

it('uses the system material on iOS, light in System Light', () => {
  platform.OS = 'ios';
  mockSource = undefined;
  mockTheme = { isLight: true, isMinimal: false, skin: null };
  const { blur, scrim } = draw();
  expect(blur.blurTarget).toBeUndefined();
  // Starts clear and grows in with the window's fade, never snapping on.
  expect(blur).toMatchObject({ intensity: 0, tint: 'light' });
  expect(blur.animatedProps).toBeDefined();
  // Pure black, so System Light's colour pass leaves it alone.
  expect(scrim).toBe('rgba(0,0,0,0.2)');
});

it.each([
  ['no feed to sample (or Android 11 and older)', () => { mockSource = undefined; }],
  ['a canvas theme', () => { mockTheme = { isLight: false, isMinimal: false, skin: { page: '#102d32' } }; }],
  ['the app in the background', () => { mockSurfaceActive = false; }],
])('falls back to a stronger tinted scrim with %s', (_, arrange) => {
  arrange();
  const { blurs, scrim } = draw();
  expect(blurs).toBe(0);
  expect(scrim).toBe('rgba(0,0,0,0.55)');
});

it('keeps Minimal flat on every platform', () => {
  for (const os of ['ios', 'android']) {
    platform.OS = os;
    mockTheme = { isLight: false, isMinimal: true, skin: null };
    const { blurs, scrim } = draw();
    expect(blurs).toBe(0);
    expect(scrim).toBe('rgba(0,0,0,0.6)');
    act(() => tree.unmount());
  }
});

it('samples nothing while the sheet is closed', () => {
  expect(draw(false).blurs).toBe(0);
  platform.OS = 'ios';
  expect(draw(false).blurs).toBe(0);
});

it.each(['android', 'ios'])('keeps the plain scrim without frost on Immersive %s', os => {
  platform.OS = os;
  Object.assign(mockTheme, { theme: 'immersive' });
  expect(draw()).toMatchObject({ blurs: 0, scrim: 'rgba(0,0,0,0.55)' });
});

it('gives every drawer the cards\' blue glass on Winter, whatever dark it was painted', () => {
  Object.assign(mockTheme, { theme: 'winter', colors: {}, skin: { pillTint: 'rgba(20,50,90,0.5)', page: '#0a1a2f', card: {} } });
  act(() => { tree = create(<SheetGlassFill style={{ backgroundColor: 'rgb(8,16,28)' }} />); });
  expect(tree.root.findAllByType('SheetFrost' as any)).toHaveLength(1);
});

it('uses the Immersive card colour for panels and keeps fixed brand accents', () => {
  Object.assign(mockTheme, { theme: 'immersive', colors: { card: '#222222' } });
  act(() => {
    tree = create(<>
      <SheetGlass />
      <SheetGlassFill allThemes style={{}} />
      <ThemeSurface />
      <AccentButtonGradient>Continue</AccentButtonGradient>
      <AccentButtonGradient neutral>Brand</AccentButtonGradient>
    </>);
  });
  const views = tree.root.findAllByType('View' as any);
  expect(views.map(view => view.props.style.at(-1).backgroundColor))
    .toEqual(['#222222', '#222222', '#222222', '#383838']);
  expect(tree.root.findAllByType('BlurView' as any)).toHaveLength(0);
  expect(tree.root.findByType('LinearGradient' as any).props.children).toBe('Brand');
});
