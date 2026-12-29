import React from 'react';
import { act, create } from 'react-test-renderer';
import {
  BaseNavigationContainer,
  createNavigationContainerRef,
  createNavigatorFactory,
  NavigationContainerRefContext,
  StackRouter,
  useNavigationBuilder,
} from '@react-navigation/core';
import { UserProfileSheetProvider, useUserProfileSheet } from '../../context/UserProfileSheetContext';
import { openSignInPage } from '../../libs/signInPage';

const mockRef: { current: any } = { current: null };
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Image: 'Image', Platform: { OS: 'android' },
  StyleSheet: { absoluteFill: { position: 'absolute' } },
}));
jest.mock('../../App', () => ({ get navigationRef() { return mockRef.current; } }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'hazy' }) }));
jest.mock('../../hooks/useUserProfileData', () => ({ prefetchUserProfile: jest.fn() }));
jest.mock('../../components/UserProfile/UserProfileBottomSheet', () => {
  const element = require('react').createElement;
  return function Profile(props: { visible: boolean }) { return element('Profile', props); };
});
jest.mock('../../components/UserProfile/ProfileSurface', () => ({ PROFILE_CLOSE_MS: 180 }));
jest.mock('../../components/UserProfile/UnderProfile', () => ({ __esModule: true, default: (props: any) => require('react').createElement('UnderProfile', props, props.children) }));
jest.mock('../../libs/visualActivity', () => ({ FeedPlaybackActiveContext: require('react').createContext(true) }));
jest.mock('../../libs/profile-presentation', () => ({ resolveProfilePresentation: () => 'modal' }));

function PlainStack(props: any) {
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
  return (
    <NavigationContent>
      {state.routes.map((route) => <React.Fragment key={route.key}>{descriptors[route.key].render()}</React.Fragment>)}
    </NavigationContent>
  );
}
const makeStack = createNavigatorFactory(PlainStack as any) as any;
const Root = makeStack();
const Pages = makeStack();
const Blank = () => null;
const AppPages = () => (
  <Pages.Navigator>
    <Pages.Screen name="Tabs" component={Blank} />
    <Pages.Screen name="SignIn" component={Blank} />
    <Pages.Screen name="FeedDetail" component={Blank} />
  </Pages.Navigator>
);

function start() {
  const ref = createNavigationContainerRef<any>();
  mockRef.current = ref;
  let profile!: ReturnType<typeof useUserProfileSheet>;
  function Grab() { profile = useUserProfileSheet(); return null; }
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <BaseNavigationContainer ref={ref}>
        <NavigationContainerRefContext.Provider value={ref as any}>
          <UserProfileSheetProvider>
            <Grab />
            <Root.Navigator><Root.Screen name="App" component={AppPages} /></Root.Navigator>
          </UserProfileSheetProvider>
        </NavigationContainerRefContext.Provider>
      </BaseNavigationContainer>,
    );
  });
  const sheet = () => tree.root.findByType('Profile' as any);
  act(() => profile.showUserProfile('member'));
  act(() => sheet().props.onOpenComplete());
  return { ref, sheet, profile: () => profile, tree };
}

beforeEach(() => {
  jest.useFakeTimers();
  (global as any).requestAnimationFrame = (fn: any) => setTimeout(fn, 16);
  (global as any).cancelAnimationFrame = clearTimeout;
});
afterEach(() => jest.useRealTimers());

it('Follow while signed out: leaving the sign-in page lands on the profile again', () => {
  const { ref, sheet, tree } = start();
  act(() => { openSignInPage(); });
  expect(ref.getCurrentRoute()!.name).toBe('SignIn');
  expect(sheet().props.visible).toBe(false);
  act(() => { jest.advanceTimersByTime(5000); });
  act(() => ref.goBack());
  expect(sheet().props).toMatchObject({ visible: true, usernameOrAddress: 'member' });
  act(() => tree.unmount());
});

it('a page that changes its own params still goes back to the profile', () => {
  const { ref, sheet, profile, tree } = start();
  act(() => { profile().hideUserProfile(); ref.navigate('App', { screen: 'FeedDetail' }); });
  act(() => { jest.advanceTimersByTime(5000); });
  act(() => ref.setParams({ inPlace: undefined }));
  act(() => ref.goBack());
  expect(sheet().props).toMatchObject({ visible: true, usernameOrAddress: 'member' });
  act(() => tree.unmount());
});

it('a profile that was closed stays closed', () => {
  const { ref, sheet, tree } = start();
  act(() => sheet().props.onDismiss());
  act(() => { ref.navigate('App', { screen: 'FeedDetail' }); });
  act(() => ref.goBack());
  expect(sheet().props.visible).toBe(false);
  act(() => tree.unmount());
});

it('a profile whose close is reported twice is still there for Back', () => {
  const { ref, sheet, profile, tree } = start();
  act(() => { profile().hideUserProfile(); ref.navigate('App', { screen: 'FeedDetail' }); });
  // A busy phone: the backstop goes off before the fade says it has ended.
  act(() => { jest.advanceTimersByTime(5000); });
  expect(sheet().props).toMatchObject({ parked: true, usernameOrAddress: 'member' });
  act(() => sheet().props.onCloseComplete());
  expect(sheet().props).toMatchObject({ parked: true, usernameOrAddress: 'member' });
  act(() => ref.goBack());
  expect(sheet().props).toMatchObject({ visible: true, parked: false, usernameOrAddress: 'member' });
  act(() => tree.unmount());
});

it('iPhone: a person tapped on a page over sign-in opens, once sign-in has gone from under it', () => {
  const { ref, sheet, profile, tree } = start();
  const { Platform } = require('react-native');
  Platform.OS = 'ios';
  act(() => sheet().props.onDismiss());
  act(() => { jest.advanceTimersByTime(5000); });
  act(() => { openSignInPage(); });
  act(() => { ref.navigate('App', { screen: 'FeedDetail' }); });
  act(() => profile().showUserProfile('host'));
  // UIKit turns a second window down, so the first goes before the profile comes.
  expect(ref.getRootState().routes[0].state!.routes.map((route: any) => route.name)).toEqual(['Tabs', 'FeedDetail']);
  expect(sheet().props.visible).toBe(false);
  act(() => { jest.advanceTimersByTime(700); });
  expect(sheet().props).toMatchObject({ visible: true, usernameOrAddress: 'host' });
  Platform.OS = 'android';
  act(() => tree.unmount());
});
