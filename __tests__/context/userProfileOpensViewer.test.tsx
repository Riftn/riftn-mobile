import React from 'react';
import { act, create } from 'react-test-renderer';
import { NavigationContainerRefContext } from '@react-navigation/core';
import { UserProfileSheetProvider, useUserProfileSheet } from '../../context/UserProfileSheetContext';
import { endProfileCover, isProfileCovering, notifyViewerLeaving } from '../../libs/profileCover';
import { ScreenNames } from '../../navigation/ScreenNames';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Image: 'Image', Platform: { OS: 'android' },
  StyleSheet: { absoluteFill: { position: 'absolute' } },
}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'hazy' }) }));
jest.mock('../../hooks/useUserProfileData', () => ({ prefetchUserProfile: jest.fn() }));
jest.mock('../../components/UserProfile/UserProfileBottomSheet', () => {
  const element = require('react').createElement;
  return function Profile(props: object) { return element('Profile', props); };
});
jest.mock('../../components/UserProfile/ProfileSurface', () => ({ PROFILE_CLOSE_MS: 120, PROFILE_WIPE_AWAY_MS: 240 }));
jest.mock('../../libs/deeplink.events', () => ({ setProfileDeepLinkHandler: jest.fn(), setProfileSheetCloser: jest.fn() }));
jest.mock('../../libs/visualActivity', () => ({ FeedPlaybackActiveContext: require('react').createContext(true) }));
jest.mock('../../libs/profile-presentation', () => ({ resolveProfilePresentation: () => 'modal' }));

function open() {
  let route: any = { key: 'post', name: ScreenNames.FeedDetail };
  const listeners = new Set<() => void>();
  const nav = {
    isReady: () => true,
    getCurrentRoute: () => route,
    addListener: (_: string, fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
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
  const sheet = () => tree.root.findByType('Profile' as any).props;
  act(() => profile.showUserProfile('member'));
  act(() => sheet().onOpenComplete());
  return { sheet, profile: () => profile, go: (next: any) => { route = next; listeners.forEach((fn) => fn()); }, done: () => act(() => tree.unmount()) };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => { endProfileCover(); jest.useRealTimers(); });

it('stays up over a replay until the replay has arrived', () => {
  const at = open();
  act(() => { at.profile().hideUserProfile(); at.go({ key: 'live', name: ScreenNames.LiveViewer }); });
  expect(at.sheet()).toMatchObject({ visible: false, held: true, usernameOrAddress: 'member' });
  act(() => { jest.advanceTimersByTime(300); });
  expect(at.sheet().held).toBe(true);
  act(() => endProfileCover());
  expect(at.sheet().held).toBe(false);
  at.done();
});

it('goes anyway when the replay never says it has arrived', () => {
  const at = open();
  act(() => { at.profile().hideUserProfile(); at.go({ key: 'live', name: ScreenNames.LiveViewer }); });
  act(() => { jest.advanceTimersByTime(650); });
  expect(at.sheet().held).toBe(false);
  at.done();
});

it('does not wait for a page, for nothing, or for Back', () => {
  const page = open();
  act(() => { page.profile().hideUserProfile(); page.go({ key: 'next', name: ScreenNames.FeedDetail }); });
  expect(page.sheet().held).toBe(false);
  page.done();
  const nothing = open();
  act(() => nothing.profile().hideUserProfile());
  act(() => { jest.advanceTimersByTime(32); });
  expect(nothing.sheet().held).toBe(false);
  nothing.done();
  const back = open();
  act(() => back.sheet().onDismiss());
  expect(back.sheet().held).toBe(false);
  expect(isProfileCovering()).toBe(false);
  back.done();
});

it('comes back over the viewer, which only goes once covered', () => {
  const at = open();
  act(() => { at.profile().hideUserProfile(); at.go({ key: 'live', name: ScreenNames.LiveViewer }); });
  expect(at.sheet().wipe).toBe(true);
  act(() => { jest.advanceTimersByTime(2000); });
  const leave = jest.fn();
  act(() => { notifyViewerLeaving('live', leave); });
  expect(at.sheet()).toMatchObject({ visible: true, wipe: true, usernameOrAddress: 'member' });
  expect(leave).not.toHaveBeenCalled();
  act(() => at.sheet().onOpenComplete());
  expect(leave).toHaveBeenCalledTimes(1);
  act(() => at.go({ key: 'post', name: ScreenNames.FeedDetail }));
  expect(at.sheet()).toMatchObject({ visible: true, wipe: true, usernameOrAddress: 'member' });
  at.done();
});

it('a profile opened inside the replay does not lose the one it was opened from', () => {
  const at = open();
  act(() => { at.profile().hideUserProfile(); at.go({ key: 'live', name: ScreenNames.LiveViewer }); });
  act(() => { jest.advanceTimersByTime(2000); });
  act(() => at.profile().showUserProfile('viewer'));
  expect(at.sheet().usernameOrAddress).toBe('viewer');
  act(() => at.sheet().onDismiss());
  act(() => at.sheet().onCloseComplete());
  expect(at.sheet().visible).toBe(false);
  act(() => { notifyViewerLeaving('live', () => {}); });
  act(() => { at.sheet().onOpenComplete(); at.go({ key: 'post', name: ScreenNames.FeedDetail }); });
  expect(at.sheet()).toMatchObject({ visible: true, usernameOrAddress: 'member' });
  // Back from it is the end of the trip.
  act(() => at.sheet().onDismiss());
  act(() => at.go({ key: 'home', name: 'Home' }));
  act(() => at.go({ key: 'post', name: ScreenNames.FeedDetail }));
  expect(at.sheet().visible).toBe(false);
  at.done();
});
