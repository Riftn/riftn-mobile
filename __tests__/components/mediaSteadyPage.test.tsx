import React from 'react';
import { act, create } from 'react-test-renderer';
import { Platform } from 'react-native';
import MediaSteadyPage from '../../components/common/MediaSteadyPage';
import { useBehindButtons } from '../../context/BehindButtonsContext';
import { setEdgeToEdgeMedia, setStackUnderClock } from '../../libs/edgeToEdgeMedia';
import { beginProfileCover, isProfileCovering, onViewerLeaving, viewerCovered } from '../../libs/profileCover';
import { ScreenNames } from '../../navigation/ScreenNames';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Platform: { OS: 'android' } }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ colors: { background: '#0b0b0b' } }) }));
jest.mock('../../components/theme/ScenePageBack', () => ({ __esModule: true, default: 'ScenePageBack' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, bottom: 24, left: 0, right: 0 }), useSafeAreaFrame: () => ({ x: 0, y: 0, width: 400, height: 800 }) }));

const stack = () => {
  const on: Record<string, any> = {};
  return {
    addListener: (type: string, cb: any) => { on[type] = cb; return () => {}; }, setOptions: jest.fn(),
    arrive: () => on.transitionEnd({ data: { closing: false } }),
    dispatch: jest.fn(),
    leave: (type: string) => {
      const event = { data: { action: { type } }, preventDefault: jest.fn() };
      on.beforeRemove(event);
      return event.preventDefault.mock.calls.length > 0;
    },
  };
};
const page = (name: string, presentation?: string, navigation = stack(), inside: React.ReactNode = 'page') => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<MediaSteadyPage name={name} routeKey={`${name}-1`} presentation={presentation} navigation={navigation}>{inside}</MediaSteadyPage>); });
  const box = () => tree.root.findAllByType('View' as any)[0].props.style;
  return { top: () => box().marginTop ?? 0, bottom: () => box().marginBottom ?? box().paddingBottom ?? 0, height: () => box().height, done: () => act(() => tree.unmount()) };
};

afterEach(() => { act(() => { setEdgeToEdgeMedia(false); setStackUnderClock(false); }); Platform.OS = 'android'; });

it('keeps an Android page below the clock whether a viewer is open or not, so nothing moves', () => {
  const post = page(ScreenNames.FeedDetail);
  const live = page(ScreenNames.LiveViewer);
  const tabs = page(ScreenNames.Root);
  const tops = () => [post.top(), live.top(), tabs.top()];
  expect(tops()).toEqual([32, 0, 0]);
  act(() => setEdgeToEdgeMedia(true));
  expect(tops()).toEqual([32, 0, 0]);
  act(() => setEdgeToEdgeMedia(false));
  expect(tops()).toEqual([32, 0, 0]);
  [post, live, tabs].forEach((p) => p.done());
});

it('draws an Android viewer at the height of the window from its first frame', () => {
  const short = page(ScreenNames.ShortsViewer);
  const story = page(ScreenNames.StoryViewer);
  const photo = page(ScreenNames.ImageViewer, 'transparentModal');
  const post = page(ScreenNames.FeedDetail);
  expect([short.height(), story.height(), photo.height(), post.height()]).toEqual([800, 800, 800, undefined]);
  [short, story, photo, post].forEach((p) => p.done());
});

it('on iPhone holds a page under a viewer down by the status bar, and only while it is open', () => {
  Platform.OS = 'ios';
  const post = page(ScreenNames.FeedDetail);
  expect(post.top()).toBe(0);
  act(() => setEdgeToEdgeMedia(true));
  expect(post.top()).toBe(32);
  act(() => setEdgeToEdgeMedia(false));
  expect(post.top()).toBe(0);
  post.done();
});

it("keeps a viewer off Android's buttons from its first frame, and the page under it where it was", () => {
  const post = page(ScreenNames.FeedDetail);
  const short = page(ScreenNames.ShortsViewer);
  const story = page(ScreenNames.StoryViewer);
  expect([post.bottom(), short.bottom(), story.bottom()]).toEqual([0, 24, 0]);
  act(() => setEdgeToEdgeMedia(true));
  expect([post.bottom(), short.bottom(), story.bottom()]).toEqual([0, 24, 0]);
  [post, short, story].forEach((p) => p.done());
});

it("runs a page with the bottom bar on behind the phone's own buttons, and keeps the others above them", () => {
  const behind: Record<string, boolean> = {};
  const Probe = ({ name }: { name: string }) => { behind[name] = useBehindButtons(); return null; };
  const bottoms = (names: string[]) => names.map((name) => {
    const shown = page(name, undefined, stack(), <Probe name={name} />);
    const bottom = shown.bottom();
    shown.done();
    return bottom;
  });
  (['android', 'ios'] as const).forEach((os) => {
    Platform.OS = os;
    expect(bottoms([ScreenNames.FeedDetail, ScreenNames.Stages, ScreenNames.CommunityDetail])).toEqual([0, 0, 0]);
    expect(bottoms([ScreenNames.Chat, ScreenNames.EditProfile])).toEqual([24, 24]);
    bottoms([ScreenNames.WrapUp]);
    expect(behind).toEqual({ FeedDetail: true, Stages: true, CommunityDetail: true, Chat: false, EditProfile: false, WrapUp: false });
  });
});

it('leaves an iPhone window of its own alone', () => {
  Platform.OS = 'ios';
  act(() => setEdgeToEdgeMedia(true));
  const sheet = page(ScreenNames.SignIn, 'modal');
  const post = page(ScreenNames.FeedDetail);
  const chat = page(ScreenNames.Chat, 'modal');
  expect([sheet.top(), post.top()]).toEqual([0, 32]);
  expect([sheet.bottom(), chat.bottom()]).toEqual([0, 0]);
  chat.done();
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

it('lets the profile go once a page or a sheet is on screen', () => {
  jest.useFakeTimers();
  const nav = stack();
  beginProfileCover();
  const list = page(ScreenNames.FollowList, 'card', nav);
  expect(isProfileCovering()).toBe(true);
  act(() => { jest.advanceTimersByTime(40); });
  expect(isProfileCovering()).toBe(false);
  expect(nav.setOptions).toHaveBeenCalledTimes(1);
  list.done();
  beginProfileCover();
  const signIn = page(ScreenNames.SignIn, 'transparentModal');
  // Sign in does not slide up under a profile (useComposerSheet): no wait.
  expect(isProfileCovering()).toBe(true);
  act(() => { jest.advanceTimersByTime(40); });
  expect(isProfileCovering()).toBe(false);
  signIn.done();
  jest.useRealTimers();
});

it('a page opened from a profile waits for the profile to cover it too', () => {
  const nav = stack();
  const off = onViewerLeaving(() => true);
  const list = page(ScreenNames.FollowList, 'card', nav);
  expect(nav.leave('GO_BACK')).toBe(true);
  viewerCovered();
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  off();
  list.done();
});

it('a viewer opened from a profile waits for the profile to cover it, then goes', () => {
  const nav = stack();
  const told = jest.fn(() => true);
  const off = onViewerLeaving(told);
  const live = page(ScreenNames.LiveViewer, 'transparentModal', nav);
  // Swapped for another page: nothing to come back to.
  expect(nav.leave('REPLACE')).toBe(false);
  expect(told).not.toHaveBeenCalled();
  expect(nav.leave('GO_BACK')).toBe(true);
  expect(told).toHaveBeenCalledWith(`${ScreenNames.LiveViewer}-1`);
  // A second Back does not start it over.
  expect(nav.leave('GO_BACK')).toBe(true);
  expect(told).toHaveBeenCalledTimes(1);
  expect(nav.dispatch).not.toHaveBeenCalled();
  viewerCovered();
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  expect(nav.leave('GO_BACK')).toBe(false);
  off();
  live.done();
});

it('a viewer opened from anywhere else goes at once', () => {
  const nav = stack();
  const off = onViewerLeaving(() => false);
  const live = page(ScreenNames.LiveViewer, 'transparentModal', nav);
  expect(nav.leave('GO_BACK')).toBe(false);
  off();
  live.done();
});

it('a viewer is never left up when the profile does not report back', () => {
  jest.useFakeTimers();
  const nav = stack();
  const off = onViewerLeaving(() => true);
  const live = page(ScreenNames.LiveViewer, 'transparentModal', nav);
  nav.leave('GO_BACK');
  jest.advanceTimersByTime(1000);
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  off();
  live.done();
  jest.useRealTimers();
});

it('gives an Android sheet the whole window, and the same page outside a sheet its margins', () => {
  const composer = page(ScreenNames.Upload, 'transparentModal');
  const bell = page(ScreenNames.Notifications, 'transparentModal');
  const plain = page(ScreenNames.SignIn, 'card');
  expect([composer.height(), composer.top(), composer.bottom()]).toEqual([800, 0, 0]);
  expect([bell.height(), bell.top(), bell.bottom()]).toEqual([800, 0, 0]);
  expect([plain.height(), plain.top(), plain.bottom()]).toEqual([undefined, 32, 24]);
  [composer, bell, plain].forEach((p) => p.done());
});

it('draws a black page black behind the clock and the buttons, on both phones', () => {
  const strips = (name: string) => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<MediaSteadyPage name={name} routeKey={`${name}-1`} navigation={stack()}>page</MediaSteadyPage>); });
    const found = tree.root.findAll((node) => (node.type as any) === 'View' && node.props.testID === 'black-page-strips').map((node) => node.props.style);
    act(() => tree.unmount());
    return found;
  };
  expect(strips(ScreenNames.ArcadeGame)).toEqual([expect.objectContaining({ top: 0, bottom: 0, backgroundColor: '#000' })]);
  Platform.OS = 'ios';
  expect(strips(ScreenNames.WrapUp)).toEqual([expect.objectContaining({ top: -32, bottom: 0 })]);
  expect(strips(ScreenNames.FeedDetail)).toEqual([]);
});

it('keeps a page opened over a video or sign-in under the clock, with the scenery behind it', () => {
  Platform.OS = 'ios';
  const draw = (overWindow: boolean, name = ScreenNames.PostInfo) => (
    <MediaSteadyPage name={name} routeKey="k" presentation="transparentModal" overWindow={overWindow} navigation={stack()}>page</MediaSteadyPage>
  );
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(draw(true)); });
  const box = () => tree.root.findAllByType('View' as any)[0].props.style;
  expect(box()).toMatchObject({ flex: 1, marginTop: 32 });
  expect(tree.root.findAllByType('ScenePageBack' as any)).toHaveLength(1);
  // A page that ends above the home line does so here too.
  act(() => tree.update(draw(true, ScreenNames.EditProfile)));
  expect(box()).toMatchObject({ marginTop: 32, marginBottom: 24 });
  act(() => tree.unmount());
});

it('gives the post over the notifications the scenery, and leaves its place to the post', () => {
  Platform.OS = 'ios';
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<MediaSteadyPage name={ScreenNames.FeedDetail} routeKey="k" presentation="transparentModal" onSheet navigation={stack()}>post</MediaSteadyPage>); });
  expect(tree.root.findAllByType('ScenePageBack' as any)).toHaveLength(1);
  expect(tree.root.findAllByType('View' as any)[0].props.style).toEqual({ flex: 1 });
  act(() => tree.unmount());
});

it('does not start a page again when the window under it goes', () => {
  Platform.OS = 'ios';
  const mounted = jest.fn();
  const Inside = () => { React.useEffect(() => { mounted(); }, []); return null; };
  const draw = (overWindow: boolean) => <MediaSteadyPage name={ScreenNames.PostInfo} routeKey="k" overWindow={overWindow} navigation={stack()}><Inside /></MediaSteadyPage>;
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(draw(true)); });
  act(() => tree.update(draw(false)));
  expect(mounted).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it('in Scroller on iPhone keeps every page under the clock and covers the video behind it', () => {
  Platform.OS = 'ios';
  act(() => setStackUnderClock(true));
  let tree!: ReturnType<typeof create>;
  const show = (name: string) => act(() => { tree = create(<MediaSteadyPage name={name} routeKey={name} navigation={stack()}>page</MediaSteadyPage>); });
  const strips = () => tree.root.findAllByProps({ testID: 'clock-strip' });
  show(ScreenNames.FeedDetail);
  expect(strips()[0].props.style).toMatchObject({ height: 32, backgroundColor: '#0b0b0b' });
  expect(tree.root.findAllByType('View' as any)[1].props.style.marginTop).toBe(32);
  act(() => setEdgeToEdgeMedia(true));
  expect(tree.root.findAllByType('View' as any)[1].props.style.marginTop).toBe(32);
  act(() => tree.unmount());
  for (const name of [ScreenNames.Root, ScreenNames.ShortsViewer]) {
    show(name);
    expect(strips()).toHaveLength(0);
    act(() => tree.unmount());
  }
});
