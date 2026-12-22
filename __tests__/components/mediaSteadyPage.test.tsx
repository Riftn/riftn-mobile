import React from 'react';
import { act, create } from 'react-test-renderer';
import { Platform } from 'react-native';
import MediaSteadyPage from '../../components/common/MediaSteadyPage';
import { setEdgeToEdgeMedia } from '../../libs/edgeToEdgeMedia';
import { beginProfileCover, isProfileCovering } from '../../libs/profileCover';
import { ScreenNames } from '../../navigation/ScreenNames';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Platform: { OS: 'android' } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, bottom: 0, left: 0, right: 0 }) }));

const stack = () => {
  let end: any;
  return { addListener: (_: string, cb: any) => { end = cb; return () => {}; }, setOptions: jest.fn(), arrive: () => end({ data: { closing: false } }) };
};
const page = (name: string, presentation?: string, navigation = stack()) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<MediaSteadyPage name={name} presentation={presentation} navigation={navigation}>page</MediaSteadyPage>); });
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
  live.done();
});
