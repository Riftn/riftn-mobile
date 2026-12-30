import React from 'react';
import { act, create } from 'react-test-renderer';
import { NavigationContainerRefContext } from '@react-navigation/core';
import { UserProfileSheetProvider, useUserProfileSheet } from '../../context/UserProfileSheetContext';
import { ScreenNames } from '../../navigation/ScreenNames';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Image: 'Image', Platform: { OS: 'ios' },
  StyleSheet: { absoluteFill: { position: 'absolute' } },
}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'hazy' }) }));
jest.mock('../../hooks/useUserProfileData', () => ({ prefetchUserProfile: jest.fn() }));
jest.mock('../../components/UserProfile/UserProfileBottomSheet', () => {
  const element = require('react').createElement;
  return function Profile(props: { visible: boolean }) { return element('Profile', props); };
});
jest.mock('../../components/UserProfile/ProfileSurface', () => ({ PROFILE_CLOSE_MS: 180 }));
jest.mock('../../components/UserProfile/UnderProfile', () => ({ __esModule: true, default: (props: any) => require('react').createElement('UnderProfile', props, props.children) }));
jest.mock('../../libs/deeplink.events', () => ({ setProfileDeepLinkHandler: jest.fn(), setProfileSheetCloser: jest.fn() }));
jest.mock('../../libs/visualActivity', () => ({ FeedPlaybackActiveContext: require('react').createContext(true) }));
jest.mock('../../libs/profile-presentation', () => ({ resolveProfilePresentation: () => 'modal' }));

function fakeNav() {
  let route: any = { key: 'home', name: 'Home' };
  const listeners = new Set<() => void>();
  return {
    nav: {
      isReady: () => true,
      getCurrentRoute: () => route,
      addListener: (_: string, fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    },
    go(next: any) { route = next; listeners.forEach((fn) => fn()); },
  };
}

it('iPhone: closing a video waits for its slide, then brings the profile back with the stage held', () => {
  jest.useFakeTimers();
  const { nav, go } = fakeNav();
  let profile!: ReturnType<typeof useUserProfileSheet>;
  function Page() { profile = useUserProfileSheet(); return null; }
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <NavigationContainerRefContext.Provider value={nav as any}>
        <UserProfileSheetProvider><Page /></UserProfileSheetProvider>
      </NavigationContainerRefContext.Provider>,
    );
  });
  const sheet = () => tree.root.findByType('Profile' as any);
  const stage = () => tree.root.findAllByType('View' as any).filter((v) => v.props.style?.backgroundColor === '#000');
  act(() => profile.showUserProfile('member'));
  act(() => sheet().props.onOpenComplete());
  // Tap a video on the profile.
  act(() => profile.hideUserProfile());
  act(() => go({ key: 'video', name: ScreenNames.ShortsViewer, params: { initialThumbnail: 'poster.jpg' } }));
  expect(stage()).toHaveLength(1);
  // Close it: back on Home, but the video is still sliding away.
  act(() => go({ key: 'home', name: 'Home' }));
  expect(sheet().props.visible).toBe(false);
  expect(stage()).toHaveLength(1);
  act(() => { jest.advanceTimersByTime(600); });
  expect(sheet().props.visible).toBe(true);
  // Home never shows: the stage stays until the profile is back in place.
  expect(stage()).toHaveLength(1);
  act(() => sheet().props.onOpenComplete());
  expect(stage()).toHaveLength(0);
  act(() => tree.unmount());
  jest.useRealTimers();
});

it('Back, a swipe or a tab: the profile stays closed when a page opened right after is left', () => {
  const { nav, go } = fakeNav();
  let profile!: ReturnType<typeof useUserProfileSheet>;
  function Page() { profile = useUserProfileSheet(); return null; }
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <NavigationContainerRefContext.Provider value={nav as any}>
        <UserProfileSheetProvider><Page /></UserProfileSheetProvider>
      </NavigationContainerRefContext.Provider>,
    );
  });
  const sheet = () => tree.root.findByType('Profile' as any);
  act(() => profile.showUserProfile('member'));
  act(() => sheet().props.onDismiss());
  expect(sheet().props.visible).toBe(false);
  act(() => go({ key: 'post', name: 'PostDetail' }));
  act(() => go({ key: 'home', name: 'Home' }));
  expect(sheet().props.visible).toBe(false);
  // A page opened from the profile itself still comes back to it.
  act(() => profile.showUserProfile('member'));
  act(() => sheet().props.onClose());
  act(() => go({ key: 'post', name: 'PostDetail' }));
  act(() => go({ key: 'home', name: 'Home' }));
  expect(sheet().props.visible).toBe(true);
  act(() => tree.unmount());
});
