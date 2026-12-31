import React from 'react';
import { PlayerScreen } from '../screens/PlayerScreen';
import { heartLive, isPostLiked, react } from '../services/engagement.service';

const { act, create } = require('react-test-renderer');
const mockPlayer = {
  status: 'readyToPlay', playing: true, currentTime: 300, duration: 0,
  play: jest.fn(), pause: jest.fn(), seekBy: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })),
};
let mockOffset = 6;
const viewers = { watching: 3, here: [{ address: '0x1', username: 'mira', displayName: 'Mira' }] };
let mockAudience: typeof viewers | undefined;
const mockNav = { isFocused: jest.fn(() => true), addListener: jest.fn(() => () => {}), dispatch: jest.fn() };
const mockRoute = { params: { kind: 'live', tokenId: 7, streamId: 'abc', sources: ['live'], title: 'Live', chatRoom: 'stream:7' } };

jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => mockRoute }));
jest.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    queryKey[1] === 'audience' ? { data: mockAudience } : {},
}));
jest.mock('../config/queryClient', () => ({}));
jest.mock('../lib/premium', () => ({ useIsPremium: () => false }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-video', () => ({ useVideoPlayer: () => mockPlayer, VideoView: 'VideoView' }));
jest.mock('expo', () => ({
  useEvent: (_: unknown, name: string, initial: object) =>
    name === 'timeUpdate' ? { ...initial, currentOffsetFromLive: mockOffset } : initial,
}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ isSignedIn: true }) }));
jest.mock('../components/ReportSheet', () => ({ ReportSheet: () => null }));
jest.mock('../components/PhoneTips', () => ({ PhoneTips: () => null }));
jest.mock('../lib/tv', () => ({ useTVEventHandler: () => {}, TVFocusGuideView: 'Guide' }));
jest.mock('../lib/open', () => ({}));
jest.mock('../lib/translateTitle', () => ({ useTranslatedTitle: (title: string) => title }));
jest.mock('../lib/useFocusColors', () => ({ useFocusColors: () => ({}) }));
jest.mock('../components/AudioPost', () => ({ useTrackLyrics: jest.fn() }));
jest.mock('../components/Focusable', () => ({ Focusable: () => null }));
jest.mock('../components/CommentsPanel', () => ({ COMMENTS_PANEL_WIDTH: 300, CommentsPanel: () => null }));
jest.mock('../components/LiveChatOverlay', () => ({ LiveChatOverlay: () => null }));
jest.mock('../components/LiveCheers', () => ({ LiveCheers: () => null }));
jest.mock('../components/TipSheet', () => ({ TipSheet: () => null }));
jest.mock('../services/liveTv.service', () => ({}));
jest.mock('../services/engagement.service', () => ({
  heartLive: jest.fn(() => Promise.resolve()), isPostLiked: jest.fn(), react: jest.fn(() => Promise.resolve()), toggleSave: jest.fn(),
}));
jest.mock('../services/music.service', () => ({}));
jest.mock('../services/live.service', () => ({}));

let tree: any;
const button = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
const open = async (alreadyLiked: boolean) => {
  (isPostLiked as jest.Mock).mockResolvedValue(alreadyLiked);
  await act(async () => { tree = create(<PlayerScreen />); });
};

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); mockOffset = 6; mockAudience = viewers; });
afterEach(() => { act(() => tree.unmount()); jest.useRealTimers(); });

it('sends every press to the streamer and likes the post once', async () => {
  await open(false);
  await act(async () => { button('Like').props.onPress(); });
  await act(async () => { button('Liked').props.onPress(); });
  expect(heartLive).toHaveBeenCalledTimes(2);
  expect(react).toHaveBeenCalledTimes(1);
});

it('never takes off a like given on another device', async () => {
  await open(true);
  await act(async () => { button('Liked').props.onPress(); });
  expect(heartLive).toHaveBeenCalledWith('abc');
  expect(react).not.toHaveBeenCalled();
});

it('rewinds a live and returns to it', async () => {
  await open(false);
  act(() => button('Rewind 10 seconds').props.onPress());
  expect(mockPlayer.seekBy).toHaveBeenLastCalledWith(-10);
  mockOffset = 26;
  act(() => button('Rewind 10 seconds').props.onPress());
  act(() => tree.update(<PlayerScreen />));
  act(() => button('Go to live').props.onPress());
  expect(mockPlayer.seekBy).toHaveBeenLastCalledWith(20);
  expect(mockPlayer.play).toHaveBeenCalled();
});

it('shows who is watching and how many are not signed in', async () => {
  const { WatchersPanel } = require('../components/WatchersPanel');
  await open(false);
  expect(tree.root.findAllByType(WatchersPanel)).toHaveLength(0);
  act(() => button('Who is watching').props.onPress());
  expect(tree.root.findByType(WatchersPanel).props.audience.here).toHaveLength(1);
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('3 watching');
  expect(text).toContain('2 more not signed in');
  act(() => button('Who is watching').props.onPress());
  expect(tree.root.findAllByType(WatchersPanel)).toHaveLength(0);
});

it('keeps the count out of the player and panel until it has evidence of viewers', async () => {
  mockAudience = undefined;
  await open(false);
  act(() => button('Who is watching').props.onPress());
  expect(JSON.stringify(tree.toJSON())).not.toContain('0 watching');
  mockAudience = { watching: 0, here: [] };
  act(() => tree.update(<PlayerScreen />));
  expect(JSON.stringify(tree.toJSON())).not.toContain('0 watching');
  mockAudience = { watching: 0, here: viewers.here };
  act(() => tree.update(<PlayerScreen />));
  const text = JSON.stringify(tree.toJSON());
  expect(text).toContain('1 watching');
  expect(text).not.toContain('more not signed in');
});
