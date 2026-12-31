import React from 'react';
import { act, create } from 'react-test-renderer';
import UserProfileBottomSheet from '../../components/UserProfile/UserProfileBottomSheet';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('../../navigation/ShellCover', () => 'ShellCover');
jest.mock('../../navigation/UnderShell', () => ({ __esModule: true, default: (props: any) => require('react').createElement('UnderShell', props, props.children) }));
jest.mock('../../navigation/RouteLoadingShell', () => 'LoadingShell');
jest.mock('../../navigation/StandaloneTabBar', () => 'StandaloneTabBar');
jest.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, StyleSheet: { absoluteFill: {}, absoluteFillObject: {}, create: (styles: any) => styles } }));
jest.mock('../../components/theme/PageBacking', () => 'PageBacking');
jest.mock('../../components/UserProfile/ProfileSurface', () => ({
  __esModule: true, PROFILE_OPEN_MS: 220,
  default: (props: any) => require('react').createElement('ProfileSurface', props, props.children),
}));
jest.mock('../../components/UserProfile/UserProfilePageContent', () => ({
  __esModule: true,
  default: (props: any) => require('react').createElement('ProfileBody', { ...props,
    songVisible: require('react').useContext(require('../../libs/visualActivity').ProfileSongVisibleContext),
  }),
}));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('opens a light Back-capable shell and mounts the real profile only after UI-thread completion', () => {
  const close = jest.fn();
  const complete = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<UserProfileBottomSheet visible usernameOrAddress="member" onClose={close} onOpenComplete={complete} />); });
  expect(tree.root.findAllByType('ProfileBody' as any)).toHaveLength(0);
  const shell = tree.root.findByType('LoadingShell' as any);
  expect(shell.props.onBack).toBe(close);
  // The bottom bar stays on screen while the shell stands in for the page.
  expect(tree.root.findAllByType('StandaloneTabBar' as any)).toHaveLength(1);
  act(() => tree.root.findByType('ProfileSurface' as any).props.onOpenComplete());
  expect(tree.root.findAllByType('ProfileBody' as any)).toHaveLength(1);
  // The opening placeholder stays over the page while it settles, bar included.
  // The same copy: a new one left a frame with nothing but the wallpaper.
  expect(tree.root.findAllByType('LoadingShell' as any)).toEqual([shell]);
  expect(tree.root.findAllByType('StandaloneTabBar' as any)).toHaveLength(1);
  // Then the built page brings its own bar, and the held one steps aside.
  act(() => jest.advanceTimersByTime(400));
  act(() => tree.root.findByType('ShellCover' as any).props.onGone());
  expect(tree.root.findAllByType('ShellCover' as any)).toHaveLength(0);
  expect(tree.root.findAllByType('StandaloneTabBar' as any)).toHaveLength(0);
  expect(complete).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it('cancels the pending full-profile mount when closed before the entrance completes', () => {
  const close = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<UserProfileBottomSheet visible usernameOrAddress="member" onClose={close} />); });
  const oldComplete = tree.root.findByType('ProfileSurface' as any).props.onOpenComplete;
  act(() => { tree.update(<UserProfileBottomSheet visible={false} usernameOrAddress="member" onClose={close} />); });
  act(() => { oldComplete(); jest.advanceTimersByTime(1000); });
  expect(tree.root.findAllByType('ProfileBody' as any)).toHaveLength(0);
  act(() => tree.unmount());
});

it('recovers from a missing completion event and can load a replacement profile', () => {
  const close = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<UserProfileBottomSheet visible usernameOrAddress="first" onClose={close} />); });
  act(() => jest.advanceTimersByTime(320));
  expect(tree.root.findByType('ProfileBody' as any).props.usernameOrAddress).toBe('first');
  act(() => { tree.update(<UserProfileBottomSheet visible usernameOrAddress="second" onClose={close} />); });
  expect(tree.root.findAllByType('ProfileBody' as any)).toHaveLength(0);
  act(() => jest.advanceTimersByTime(320));
  expect(tree.root.findByType('ProfileBody' as any).props.usernameOrAddress).toBe('second');
  act(() => tree.unmount());
});

it('disables profile music as soon as dismissal starts, before parking', () => {
  const close = jest.fn();
  let tree!: ReturnType<typeof create>;
  const sheet = (visible: boolean, parked = false) =>
    <UserProfileBottomSheet visible={visible} parked={parked} usernameOrAddress="member" onClose={close} />;
  act(() => { tree = create(sheet(true)); });
  act(() => tree.root.findByType('ProfileSurface' as any).props.onOpenComplete());
  const songVisible = () => tree.root.findByType('ProfileBody' as any).props.songVisible;
  expect(songVisible()).toBe(true);
  act(() => { tree.update(sheet(false)); });
  expect(songVisible()).toBe(false);
  act(() => { tree.update(sheet(false, true)); });
  expect(songVisible()).toBe(false);
  act(() => { tree.update(sheet(true)); });
  expect(songVisible()).toBe(true);
  act(() => tree.unmount());
});

it('stays solid until the page under it is out of the way, and from the moment it is back', () => {
  const close = jest.fn();
  let tree!: ReturnType<typeof create>;
  const sheet = (visible: boolean, covering: boolean) =>
    <UserProfileBottomSheet visible={visible} covering={covering} usernameOrAddress="member" onClose={close} />;
  const solid = () => tree.root.findByType('PageBacking' as any).props.solid;
  act(() => { tree = create(sheet(true, false)); });
  expect(solid()).toBe(true);
  act(() => tree.root.findByType('ProfileSurface' as any).props.onOpenComplete());
  // The real page is up, the feed is not aside yet.
  expect(solid()).toBe(true);
  act(() => { tree.update(sheet(true, true)); });
  expect(solid()).toBe(false);
  act(() => { tree.update(sheet(false, false)); });
  expect(solid()).toBe(true);
  act(() => tree.unmount());
});
