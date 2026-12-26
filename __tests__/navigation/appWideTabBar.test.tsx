import React from 'react';
import { act, create } from 'react-test-renderer';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: 'android' },
  StyleSheet: { create: (s: object) => s, absoluteFill: { position: 'absolute' }, absoluteFillObject: { position: 'absolute' } },
  View: 'View',
}));
let mockSeen: { value: number } | undefined;
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'Reanimated.View' },
  makeMutable: (value: number) => ({ value }),
  useSharedValue: (value: number) => {
    const held = jest.requireActual('react').useRef({ value }).current;
    mockSeen = held;
    return held;
  },
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined) }));
jest.mock('../../navigation/StandaloneTabBar', () => 'Bar');
jest.mock('../../libs/perfTrace', () => ({ usePerfProbe: () => undefined }));
let mockRoute = 'Home';
jest.mock('../../App', () => ({ navigationRef: { isReady: () => true, getCurrentRoute: () => ({ name: mockRoute }), addListener: () => () => undefined } }));

const AppWideTabBar = require('../../navigation/AppWideTabBar').default;
const { frontRouteName, noteFrontRoute, useRegisterOwnTabBar } = require('../../libs/tab-bar-presence');
const { notePageShown } = require('../../libs/returnTrip');

const front = (name: string) => act(() => { mockRoute = name; noteFrontRoute(name); });
function mount() {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<AppWideTabBar />); });
  return {
    shown: () => {
      const views = tree.root.findAllByType('View' as any);
      return views.length > 0 && views[0].props.style.display !== 'none';
    },
    done: () => act(() => tree.unmount()),
  };
}

beforeEach(() => { jest.useFakeTimers(); front('Home'); });
afterEach(() => jest.useRealTimers());

it('is there from the commit that opens a page over the tabs', () => {
  const bar = mount();
  expect(bar.shown()).toBe(false);
  front('Leaderboard');
  expect(bar.shown()).toBe(true);
  bar.done();
});

it('stays on Back until the tabs are in view again', () => {
  const bar = mount();
  front('Leaderboard');
  front('Home');
  expect(bar.shown()).toBe(true);
  act(() => notePageShown('Root-1'));
  expect(bar.shown()).toBe(false);
  // The tabs never say so: it still goes.
  front('Leaderboard');
  front('Home');
  act(() => { jest.advanceTimersByTime(600); });
  expect(bar.shown()).toBe(false);
  bar.done();
});

it('goes at once for a page with no bar, or one that draws its own', () => {
  const bar = mount();
  front('Leaderboard');
  front('FullscreenVideo');
  expect(bar.shown()).toBe(false);
  front('Leaderboard');
  front('Home');
  const Own = () => { useRegisterOwnTabBar(true); return null; };
  let own!: ReturnType<typeof create>;
  act(() => { own = create(<Own />); });
  expect(bar.shown()).toBe(false);
  act(() => own.unmount());
  bar.done();
});

it('reads the page in front through a stack inside a page', () => {
  expect(frontRouteName({ index: 1, routes: [{ name: 'Root' }, { name: 'Settings' }] })).toBe('Settings');
  expect(frontRouteName({ index: 0, routes: [{ name: 'Root', state: { index: 1, routes: [{ name: 'Home' }, { name: 'Explore' }] } }] })).toBe('Explore');
});

it('waits see-through under a page with no bar, and fades in with the page that comes back', () => {
  const bar = mount();
  front('Communities');
  expect(mockSeen?.value).toBe(1);
  front('ImageViewer');
  expect(mockSeen?.value).toBe(0);
  front('Communities');
  expect(bar.shown()).toBe(true);
  expect(mockSeen?.value).toBe(1);
  bar.done();
});
