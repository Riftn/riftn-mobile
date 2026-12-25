import React from 'react';
import { act, create } from 'react-test-renderer';
import Backdrop, { SCENE_RETRY_MS } from '../../components/theme/ThemeBackdrop';
import { setBackdropFrost, getBackdropFrost } from '../../libs/backdropFrost';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 36 }, View: 'View', StyleSheet: { absoluteFill: {}, create: (s: unknown) => s } }));
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ localUri: 'file://scene.html', downloadAsync: async () => undefined }) } }));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: async () => '<html><head></head></html>' }));
jest.mock('react-native-reanimated', () => ({ useFrameCallback: () => ({ setActive: () => {} }) }));
jest.mock('../../libs/deviceTier', () => ({ deviceTier: () => 'high', sceneMovesOnScroll: () => false }));
jest.mock('../../components/theme/GlassBackdrop', () => () => null);
jest.mock('../../components/theme/WinterBackdrop', () => () => null);
jest.mock('../../libs/backdropFrost', () => {
  let frost: string | null = null;
  return {
    FROST_ENABLED: false, frostClock: { value: 0 },
    getBackdropFrost: () => frost, setBackdropFrost: (v: string | null) => { frost = v; },
    subscribeBackdropFrost: () => () => {}, setBackdropFrostSize: () => {},
  };
});

// memo() skips a re-render without new props; the real provider re-renders it on a theme change.
let rev = 0;
const ThemeBackdrop = () => <Backdrop {...({ rev: ++rev } as object)} />;

const SKIN = { page: '#030303' };
let mockTheme = { skin: null as null | typeof SKIN, theme: 'system', isLight: true, themeHues: {}, brandColors: [] };
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockTheme }));

const systemLight = () => ({ skin: null, theme: 'system', isLight: true, themeHues: {}, brandColors: [] });
const scrollerLight = () => ({ skin: SKIN, theme: 'scroller', isLight: true, themeHues: {}, brandColors: [] });
const scroller = () => ({ skin: { page: '#000000' }, theme: 'scroller', isLight: false, themeHues: {}, brandColors: [] });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('draws no dark scene under Scroller Light across repeated switches with System Light', async () => {
  let tree!: ReturnType<typeof create>;
  mockTheme = systemLight();
  act(() => { tree = create(<ThemeBackdrop />); });
  for (let i = 0; i < 4; i++) {
    mockTheme = i % 2 ? systemLight() : scrollerLight();
    act(() => { tree.update(<ThemeBackdrop />); });
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(tree.toJSON()).toBeNull();
    expect(tree.root.findAll((n) => (n.type as unknown) === 'WebView')).toHaveLength(0);
  }
});

it('drops Scroller frost when switching from Scroller to Scroller Light', async () => {
  let tree!: ReturnType<typeof create>;
  mockTheme = scroller();
  act(() => { tree = create(<ThemeBackdrop />); });
  await act(async () => { jest.advanceTimersByTime(1000); });
  setBackdropFrost('data:image/png;base64,x');
  mockTheme = scrollerLight();
  act(() => { tree.update(<ThemeBackdrop />); });
  expect(getBackdropFrost()).toBeNull();
  expect(tree.toJSON()).toBeNull();
});

it('brings the scene back after the system took it away, and stops asking on a phone that keeps doing so', async () => {
  let tree!: ReturnType<typeof create>;
  mockTheme = scroller();
  act(() => { tree = create(<ThemeBackdrop />); });
  await act(async () => { jest.advanceTimersByTime(1000); });
  for (let i = 0; i < 10; i++) await act(async () => { await Promise.resolve(); });
  const scenes = () => tree.root.findAll((n) => (n.type as unknown) === 'WebView');
  for (const wait of SCENE_RETRY_MS) {
    expect(scenes()).toHaveLength(1);
    act(() => scenes()[0].props.onRenderProcessGone());
    expect(scenes()).toHaveLength(0);
    act(() => { jest.advanceTimersByTime(wait - 1); });
    expect(scenes()).toHaveLength(0);
    act(() => { jest.advanceTimersByTime(1); });
  }
  act(() => scenes()[0].props.onRenderProcessGone());
  act(() => { jest.advanceTimersByTime(600_000); });
  expect(scenes()).toHaveLength(0);
  act(() => tree.unmount());
});
