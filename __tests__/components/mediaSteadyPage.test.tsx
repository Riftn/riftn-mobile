import React from 'react';
import { act, create } from 'react-test-renderer';
import { Platform } from 'react-native';
import MediaSteadyPage from '../../components/common/MediaSteadyPage';
import { setEdgeToEdgeMedia } from '../../libs/edgeToEdgeMedia';
import { beginProfileCover, isProfileCovering, isViewerFromProfile, onViewerLeaving } from '../../libs/profileCover';
import { ScreenNames } from '../../navigation/ScreenNames';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Platform: { OS: 'android' } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, bottom: 0, left: 0, right: 0 }) }));

const stack = () => {
  const on: Record<string, any> = {};
  return {
    addListener: (type: string, cb: any) => { on[type] = cb; return () => {}; }, setOptions: jest.fn(),
    arrive: () => on.transitionEnd({ data: { closing: false } }),
    leave: (type: string) => on.beforeRemove({ data: { action: { type } } }),
  };
};
const page = (name: string, presentation?: string, navigation = stack()) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<MediaSteadyPage name={name} routeKey={`${name}-1`} presentation={presentation} navigation={navigation}>page</MediaSteadyPage>); });
  return { top: () => tree.root.findByType('View' as any).props.style.paddingTop ?? 0, done: () => act(() => tree.unmount()) };
};

afterEach(() => { act(() => setEdgeToEdgeMedia(false)); Platform.OS = 'android'; });

it('holds a page under a viewer down by the status bar, and only that page', () => {
  const post = page(ScreenNames.FeedDetail);
  const live = page(ScreenNames.LiveViewer);
  const tabs = page(ScreenNames.Root);
  expect(post.top()).toBe(0);
  act(() => setEdgeToEdgeMedia(true));
  expect([post.top(), live.top(), tabs.top()]).toEqual([32, 0, 0]);
  act(() => setEdgeToEdgeMedia(false));
  expect(post.top()).toBe(0);
  [post, live, tabs].forEach((p) => p.done());
});

it('leaves an iPhone window of its own alone', () => {
  Platform.OS = 'ios';
  act(() => setEdgeToEdgeMedia(true));
  const sheet = page(ScreenNames.SignIn, 'modal');
  const post = page(ScreenNames.FeedDetail);
  expect([sheet.top(), post.top()]).toEqual([0, 32]);
  [sheet, post].forEach((p) => p.done());
});

it('lets the profile go once the viewer under it has arrived, and gives it its slide back', () => {
  const nav = stack();
  beginProfileCover();
  const live = page(ScreenNames.LiveViewer, 'transparentModal', nav);
  expect(isProfileCovering()).toBe(true);
  act(() => nav.arrive());
  expect(isProfileCovering()).toBe(false);
  expect(nav.setOptions).toHaveBeenCalledTimes(1);
  expect(isViewerFromProfile(`${ScreenNames.LiveViewer}-1`)).toBe(true);
  live.done();
  expect(isViewerFromProfile(`${ScreenNames.LiveViewer}-1`)).toBe(false);
});

it('says so before a viewer goes back, and not when it is swapped for another page', () => {
  const nav = stack();
  const told = jest.fn();
  const off = onViewerLeaving(told);
  const live = page(ScreenNames.LiveViewer, 'transparentModal', nav);
  nav.leave('REPLACE');
  expect(told).not.toHaveBeenCalled();
  nav.leave('GO_BACK');
  expect(told).toHaveBeenCalledWith(`${ScreenNames.LiveViewer}-1`);
  off();
  live.done();
});
