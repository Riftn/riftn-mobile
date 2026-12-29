import React from 'react';
import { Pressable } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Image } from 'expo-image';
import StoryViewer from '../../components/Stories/StoryViewer';
import StoryComments from '../../components/Stories/StoryComments';
import { sendStoryReply } from '../../components/Stories/story-reply';
import { markStoryViewed, deleteStory, getStoryComments, type ShelfEntry, type StoryItem } from '../../services/stories.service';
import { markActivityViewed } from '../../libs/activity-viewed';
import { hasAudioFocus, requestAudioFocus } from '../../libs/audioFocus';
import { requestFeedVideoFocus } from '../../libs/feedVideoFocus';

jest.mock("../../components/ui/LoadErrorState", () => ({ __esModule: true, default: () => null }));
jest.mock('@react-native-masked-view/masked-view', () => 'MaskedView');
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
let mockReduceMotion: (value: boolean) => void;
const mockStart = jest.fn();
const mockPosition = jest.fn();
let mockPan: Record<string, (event: object, gesture: object) => boolean | void>;
jest.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(true),
    addEventListener: (_: string, listener: typeof mockReduceMotion) => {
      mockReduceMotion = listener;
      return { remove: jest.fn() };
    },
  },
  View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable',
  TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView',
  KeyboardAvoidingView: 'KeyboardAvoidingView', ActivityIndicator: 'ActivityIndicator',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PanResponder: { create: (handlers: typeof mockPan) => { mockPan = handlers; return { panHandlers: {} }; } },
  Animated: {
    View: 'Animated.View',
    Value: function Value() { return { setValue: mockPosition, stopAnimation: () => undefined, interpolate: () => 0 }; },
    spring: () => ({ start: (done?: () => void) => done?.() }),
    // Turns between people; the bars filling and the covers letting go are not counted.
    timing: (_: unknown, { duration, easing }: { duration: number; easing?: { linear?: boolean } }) => (easing && !easing.linear && duration <= 340
      ? { start: mockStart, stop: () => undefined } : { start: () => undefined, stop: () => undefined }),
  },
  Easing: { bezier: () => (value: number) => value, linear: Object.assign((value: number) => value, { linear: true }) },
  Platform: { OS: 'ios', select: (options: any) => options.ios },
  StyleSheet: { absoluteFill: {}, create: (value: object) => value, flatten: (value: object) => Array.isArray(value) ? Object.assign({}, ...value) : value },
}));
jest.mock('../../components/Hide/HidePersonPanel', () => ({ __esModule: true, default: 'HidePersonPanel' }));
jest.mock('../../components/Stories/WaitRing', () => ({ WaitRing: 'WaitRing' }));
jest.mock('expo-image', () => {
  // A host element that also answers Image.prefetch.
  const { forwardRef, createElement } = jest.requireActual('react');
  return { Image: Object.assign(forwardRef((props: object, ref: unknown) => createElement('Image', { ...props, ref })), { prefetch: (urls: string[], cache: string) => mockPrefetch(urls, cache) }) };
});
const mockPrefetch = jest.fn(async (_urls: string[], _cache: string) => true);
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'ReanimatedView' },
  useSharedValue: (value: unknown) => ({ value }),
  useAnimatedStyle: (style: () => unknown) => style(),
  withDelay: (_: number, value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('expo-clipboard', () => ({}));
const mockPlayer = { addListener: jest.fn(() => ({ remove: jest.fn() })), play: jest.fn(), pause: jest.fn() };
jest.mock('expo-video', () => ({ useVideoPlayer: () => mockPlayer, VideoView: 'VideoView' }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 40, bottom: 30 }),
  useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}) }));
jest.mock('../../context/WebSocketContext', () => ({ useWebSocketApi: () => ({}) }));
jest.mock('../../components/Stories/story-reply', () => ({ sendStoryReply: jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'owner' }), useAuthActions: () => ({ requireAuth: (fn: () => void) => fn() }) }));
jest.mock('../../context/ThemeContext', () => ({ DarkRoomProvider: ({ children }: React.PropsWithChildren) => children, useAppTheme: () => ({ theme: 'system', colors: { accent: '#fff' } }) }));
jest.mock('../../components/Stories/StoryRoom', () => ({ FloatHearts: () => null, ReplyTo: () => null, TEXT_SHADOW: {} }));
jest.mock('../../components/common/ViewerChrome', () => ({ ChromeFill: () => null, CHROME_HAIRLINE: 'rgba(255,255,255,0.15)' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/DM/ShareToDmSheet', () => () => null);
jest.mock('../../components/Stories/MomentIcons', () => ({ MomentHeart: 'MomentHeart', MomentComment: 'MomentComment', MomentShare: 'MomentShare' }));
jest.mock('../../components/Stories/MomentCaption', () => () => null);
jest.mock('../../components/common/PageContentSkeleton', () => 'PageContentSkeleton');
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../libs/activity-viewed', () => ({ markActivityViewed: jest.fn() }));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => null, BADGE_ORDER: [] }));
jest.mock('../../services/stories.service', () => ({
  momentStill: (item?: StoryItem) => item?.type === 'video' ? item.posterUrl : item?.mediaUrl ?? null,
  markStoryViewed: jest.fn(async () => undefined),
  deleteStory: jest.fn(async () => ({ ok: true })),
  getStoryComments: jest.fn(async () => ({ comments: [], commentCount: 0, allowComments: true, next: null })),
}));
jest.mock('../../store/stories.store', () => ({}));
jest.mock('../../navigation/openPostOverStory', () => ({ openPostOverStory: jest.fn() }));
let mockFollow: Record<string, { isFollowing: boolean; isFollowRequestPending?: boolean }> = {};
jest.mock('../../hooks/useSearchFollowState', () => ({ useSearchFollowStates: () => mockFollow }));
const mockOwnEdgeSwipe = jest.fn();
jest.mock('../../hooks/useSwipeBack', () => ({ useOwnEdgeSwipe: () => mockOwnEdgeSwipe() }));

function mount(durations: number[], author = 'owner', nextAuthor?: string, video = false) {
  const items: StoryItem[] = durations.map((durationMs, index) => ({
    id: `moment-${index}`, type: 'photo', durationMs, mediaUrl: `https://example.com/${index}.jpg`,
    mentions: [], audience: 'everyone', createdAt: new Date().toISOString(), viewed: false,
    address: author, status: 'ready', posterUrl: null, overlayUrl: null, width: 1080, height: 1920,
    muted: false, caption: null, song: null, allowReplies: true, liked: false, commentCount: 3,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  }));
  const entries: ShelfEntry[] = [{
    author: { address: author, username: author, displayName: null, avatarImageUrl: null },
    own: author === 'owner', following: false, seen: false, latestAt: items[0].createdAt, items,
  }];
  if (nextAuthor) entries.push({
    ...entries[0], own: false,
    author: { ...entries[0].author, address: nextAuthor, username: nextAuthor },
    items: [{ ...items[0], id: 'next', address: nextAuthor, type: video ? 'video' : 'photo' }],
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const onClose = jest.fn();
  const viewer = render(<QueryClientProvider client={client}><StoryViewer entries={entries} index={0} onOpenProfile={jest.fn()} onClose={onClose} /></QueryClientProvider>);
  const load = () => fireEvent(viewer.UNSAFE_getAllByType(Image).find(image => image.props.onLoad)!, 'load');
  return { viewer, onClose, load, dispose: () => { viewer.unmount(); client.clear(); } };
}

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
afterEach(() => jest.useRealTimers());

it('pauses both muted feed video and audible background media even for a photo Moment', () => {
  const stopFeed = jest.fn();
  const stopAudio = jest.fn();
  requestFeedVideoFocus(stopFeed);
  requestAudioFocus(stopAudio);

  const { dispose } = mount([30_000]);
  expect(stopFeed).toHaveBeenCalledTimes(1);
  expect(stopAudio).toHaveBeenCalledTimes(1);
  expect(hasAudioFocus()).toBe(true);
  dispose();
  expect(hasAudioFocus()).toBe(false);
});

it('draws the photo whole from the first frame, not cropped until the page is measured', () => {
  const { viewer, dispose } = mount([30_000]);
  const photo = () => viewer.UNSAFE_getAllByType(Image).find(image => image.props.onLoad)!;
  const first = photo();
  expect(first.props.contentFit).toBe('contain');
  const frame = viewer.UNSAFE_root.findAll(node => typeof node.props.onLayout === 'function' && !!node.props.style?.overflow)[0];
  fireEvent(frame, 'layout', { nativeEvent: { layout: { width: 390, height: 844 } } });
  expect(photo().instance).toBe(first.instance);
  expect(photo().props.contentFit).toBe('contain');
  dispose();
});

it('waits for the photo to load and honours its selected duration while the menu pauses it', () => {
  const { viewer, onClose, load, dispose } = mount([37_000]);
  act(() => jest.advanceTimersByTime(40_000));
  expect(onClose).not.toHaveBeenCalled();
  load();
  act(() => jest.advanceTimersByTime(20_000));
  fireEvent.press(viewer.getByLabelText('Story options'));
  act(() => jest.advanceTimersByTime(40_000));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.press(viewer.getByTestId('story-sheet-back', { includeHiddenElements: true }));
  act(() => jest.advanceTimersByTime(16_950));
  expect(onClose).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(50));
  expect(onClose).toHaveBeenCalledTimes(1);
  dispose();
});

it('gives the next photo its full duration after the current photo is deleted', async () => {
  const { viewer, onClose, load, dispose } = mount([30_000, 10_000]);
  load();
  act(() => jest.advanceTimersByTime(8_000));
  fireEvent.press(viewer.getByLabelText('Story options'));
  fireEvent.press(viewer.getByText('Delete story'));
  await act(async () => { fireEvent.press(viewer.getByText('Delete')); });
  expect(deleteStory).toHaveBeenCalledWith('moment-0');
  expect(viewer.UNSAFE_getAllByType(Image).find(image => image.props.onLoad)!.props.source.uri).toBe('https://example.com/1.jpg');
  load();
  act(() => jest.advanceTimersByTime(9_950));
  expect(onClose).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(50));
  expect(onClose).toHaveBeenCalledTimes(1);
  dispose();
});


it('sends the composer draft privately and opens public comments separately', async () => {
  const { viewer, dispose } = mount([30_000], 'author');
  let finish: (outcome: 'sent') => void = () => {};
  jest.mocked(sendStoryReply).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const field = viewer.getByPlaceholderText('Reply');
  fireEvent.changeText(field, 'Private');
  fireEvent(field, 'submitEditing');
  fireEvent(field, 'submitEditing');
  expect(sendStoryReply).toHaveBeenCalledTimes(1);
  expect(sendStoryReply).toHaveBeenCalledWith('moment-0', 'Private', expect.any(String), 'owner', expect.any(Object));
  expect(getStoryComments).not.toHaveBeenCalled();
  expect(viewer.queryByPlaceholderText(/^Add a comment/)).toBeNull();

  await act(async () => { finish('sent'); });
  expect(viewer.getByPlaceholderText('Reply').props.value).toBe('');
  await act(async () => { fireEvent.press(viewer.getByLabelText('Comments')); });
  expect(getStoryComments).toHaveBeenCalledTimes(1);
  expect(viewer.getByPlaceholderText(/^Add a comment/)).toBeTruthy();
  const thread = within(viewer.UNSAFE_getByType(StoryComments));
  fireEvent.press(thread.getByLabelText('Close'));
  expect(viewer.queryByPlaceholderText(/^Add a comment/)).toBeNull();
  expect(viewer.getByLabelText('Comments')).toBeTruthy();
  expect(sendStoryReply).toHaveBeenCalledTimes(1);
  dispose();
});

it('keeps sideways swipes for changing person instead of the page swipe back', () => {
  const { dispose } = mount([30_000]);
  expect(mockOwnEdgeSwipe).toHaveBeenCalled();
  dispose();
});

it('advances photo progress without rebuilding the cube during a turn', () => {
  const { viewer, load, dispose } = mount([1000], 'owner', 'other');
  act(() => mockReduceMotion(false));
  fireEvent.press(viewer.UNSAFE_getAllByType(Pressable).filter(node => node.props.delayLongPress === 180)[1]);
  load();
  const pageStyle = viewer.getByTestId('story-page').props.style;
  for (const now of [10, 20, 30]) {
    act(() => jest.advanceTimersByTime(100));
    expect(viewer.getByRole('progressbar').props.accessibilityValue.now).toBe(now);
    expect(viewer.getByTestId('story-page').props.style).toBe(pageStyle);
  }
  dispose();
});

it('animates only author changes and stops immediately when motion is reduced', () => {
  const { viewer, dispose } = mount([1000, 1000], 'owner', 'other');
  act(() => mockReduceMotion(false));
  const tap = (side: number) => fireEvent.press(viewer.UNSAFE_getAllByType(Pressable)
    .filter(node => node.props.delayLongPress === 180)[side]);
  tap(1);
  expect(mockStart).not.toHaveBeenCalled();
  tap(1);
  expect(mockStart).toHaveBeenCalledTimes(1);
  const page = () => within(viewer.getByTestId('story-page'));
  expect(page().getByLabelText('owner')).toBeTruthy();
  act(() => mockReduceMotion(true));
  expect(page().getByLabelText('other')).toBeTruthy();
  tap(0);
  expect(mockStart).toHaveBeenCalledTimes(1);
  dispose();
});

it.each([false, true])('previews the full drag and cancels without viewing the next author (reduced=%s)', reduced => {
  const { viewer, dispose, load } = mount([30_000], 'owner', 'other');
  act(() => mockReduceMotion(reduced));
  const move = { dx: -20, dy: 0, moveY: 400 };
  expect(mockPan.onMoveShouldSetPanResponder({}, move)).toBe(true);
  act(() => { mockPan.onPanResponderGrant({}, { ...move, dx: 0 }); });
  expect(mockPosition).toHaveBeenCalledWith(reduced ? 0 : 20 / 390);
  act(() => { mockPan.onPanResponderMove({}, { ...move, dx: -6 }); });
  expect(mockPosition).toHaveBeenCalledWith(reduced ? 0 : 26 / 390);
  act(() => { mockPan.onPanResponderTerminate({}, move); });
  act(() => mockStart.mock.calls.at(-1)![0]({ finished: true }));
  load();
  expect(within(viewer.getByTestId('story-page')).getByLabelText('owner')).toBeTruthy();
  expect(markStoryViewed).not.toHaveBeenCalled();
  expect(markActivityViewed).not.toHaveBeenCalledWith(['story:next']);
  dispose();
});

it('returns to the same author on a quick reversal to the touch origin', () => {
  const { viewer, dispose, onClose } = mount([30_000], 'owner', 'other');
  act(() => mockReduceMotion(false));
  const move = { dx: -30, dy: 0, moveY: 400 };
  expect(mockPan.onMoveShouldSetPanResponder({}, move)).toBe(true);
  act(() => { mockPan.onPanResponderGrant({}, { ...move, dx: 0 }); });
  act(() => { mockPan.onPanResponderRelease({}, { ...move, dx: 30, vx: 0.6 }); });
  expect(onClose).not.toHaveBeenCalled();
  act(() => mockStart.mock.calls.at(-1)![0]({ finished: true }));
  expect(within(viewer.getByTestId('story-page')).getByLabelText('owner')).toBeTruthy();
  expect(markStoryViewed).not.toHaveBeenCalled();
  dispose();
});

it('uses the author fallback on a video cover without a poster', () => {
  const { viewer, dispose } = mount([30_000], 'owner', 'other', true);
  const next = viewer.getAllByTestId('story-cover', { includeHiddenElements: true })[1];
  expect(next.findByProps({ name: 'other', size: 96 })).toBeTruthy();
  dispose();
});

it('has the next picture and the next person ready before anyone asks', () => {
  const { viewer, dispose } = mount([30_000, 30_000], 'owner', 'other');
  expect(mockPrefetch).toHaveBeenCalledWith(['https://example.com/1.jpg', 'https://example.com/0.jpg'], 'memory-disk');
  // One cover for the person here (let go of) and one for the person next.
  expect(viewer.getAllByTestId('story-cover', { includeHiddenElements: true })).toHaveLength(2);
  dispose();
});

it('never takes backfaceVisibility off the page while people are flicked through', () => {
  // The very diff React Native sends to the phone. Android throws on a null here.
  const { diff } = jest.requireActual('react-native/Libraries/ReactNative/ReactFabricPublicInstance/ReactNativeAttributePayload');
  const attributes = { style: { backfaceVisibility: true, backgroundColor: true, overflow: true } };
  const { viewer, dispose } = mount([30_000], 'owner', 'other');
  act(() => mockReduceMotion(false));
  const page = () => ({ style: viewer.getByTestId('story-page').props.style });
  const tap = (side: number) => fireEvent.press(viewer.UNSAFE_getAllByType(Pressable)
    .filter(node => node.props.delayLongPress === 180)[side]);
  const settle = () => act(() => mockStart.mock.calls.at(-1)![0]({ finished: true }));
  const sent: Record<string, unknown>[] = [];
  let before = page();
  const step = (run: () => void) => {
    run();
    const after = page();
    sent.push(diff(before, after, attributes) ?? {});
    before = after;
  };
  for (let flick = 0; flick < 20; flick++) {
    step(() => tap(flick % 2 ? 0 : 1));
    // Every third flick lands before the turn has finished.
    if (flick % 3) step(settle);
  }
  expect(mockStart).toHaveBeenCalledTimes(20);
  expect(sent.filter(update => update.backfaceVisibility === null)).toEqual([]);
  dispose();
});

it('offers Follow only to people you are known not to follow', () => {
  const shown = (state?: { isFollowing: boolean; isFollowRequestPending?: boolean }) => {
    mockFollow = state ? { friend: state } : {};
    const { viewer } = mount([5000], 'friend') as unknown as { viewer: ReturnType<typeof render> };
    const found = viewer.queryByLabelText('Follow') !== null;
    viewer.unmount();
    return found;
  };
  expect(shown()).toBe(false);
  expect(shown({ isFollowing: true })).toBe(false);
  expect(shown({ isFollowing: false, isFollowRequestPending: true })).toBe(false);
  expect(shown({ isFollowing: false })).toBe(true);
  mockFollow = {};
});
