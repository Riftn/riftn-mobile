import React from 'react';
import { BackHandler } from 'react-native';
import { PlayerScreen } from '../screens/PlayerScreen';
import { Focusable } from '../components/Focusable';
import { TipSheet } from '../components/TipSheet';
import { LiveChatOverlay } from '../components/LiveChatOverlay';
import { requestTip } from '../services/tvRequest.service';

const { act, create } = require('react-test-renderer');
const mockPlayer = {
  status: 'readyToPlay', playing: true, currentTime: 8, duration: 300,
  play: jest.fn(), pause: jest.fn(), seekBy: jest.fn(),
};
const mockNav = { isFocused: jest.fn(() => true), addListener: jest.fn(() => () => {}), dispatch: jest.fn() };
const mockRoute = { params: {
  kind: 'video', tokenId: 7, sources: ['recording'], title: 'Replay', creatorAddress: 'creator',
  chatRoom: 'stream:7', replayStartedAt: 1000,
} };
let mockRemote: (event: { eventType: string }) => void;

jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav, useRoute: () => mockRoute }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({}) }));
jest.mock('../config/queryClient', () => ({}));
jest.mock('../lib/premium', () => ({ useIsPremium: () => false }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-video', () => ({ useVideoPlayer: () => mockPlayer, VideoView: 'VideoView' }));
jest.mock('expo', () => ({ useEvent: (_: unknown, name: string, initial: unknown) => initial }));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ isSignedIn: true }) }));
jest.mock('../components/ReportSheet', () => ({ ReportSheet: () => null }));
jest.mock('../components/PhoneTips', () => ({ PhoneTips: () => null }));
jest.mock('../lib/tv', () => ({
  useTVEventHandler: (fn: typeof mockRemote) => { mockRemote = fn; }, TVFocusGuideView: 'Guide',
}));
jest.mock('../lib/open', () => ({}));
jest.mock('../lib/translateTitle', () => ({ useTranslatedTitle: (title: string) => title }));
jest.mock('../lib/useFocusColors', () => ({ useFocusColors: () => ({}) }));
jest.mock('../components/AudioPost', () => ({ useTrackLyrics: jest.fn() }));
jest.mock('../components/Focusable', () => ({ Focusable: () => null }));
jest.mock('../components/CommentsPanel', () => ({
  COMMENTS_PANEL_WIDTH: 300,
  CommentsPanel: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null,
}));
jest.mock('../components/LiveChatOverlay', () => ({ LiveChatOverlay: () => null }));
jest.mock('../services/liveTv.service', () => ({}));
jest.mock('../services/engagement.service', () => ({}));
jest.mock('../services/music.service', () => ({}));
jest.mock('../services/live.service', () => ({}));
jest.mock('../services/tvTip.service', () => ({ tvTipRoom: () => new Promise(() => {}) }));
jest.mock('../services/tvRequest.service', () => ({ requestTip: jest.fn(), pollRequest: jest.fn() }));

it('keeps replay chat in Comments and prevents covered player controls from handling remote input', () => {
  jest.useFakeTimers();
  const listeners = new Set<() => boolean | null | undefined>();
  const back = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
    listeners.add(handler);
    return { remove: () => { listeners.delete(handler); } };
  });
  const pressBack = () => act(() => {
    expect([...listeners].reverse().some(handler => handler())).toBe(true);
  });
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<PlayerScreen />); });
  const button = (label: string) => tree.root.findByProps({ accessibilityLabel: label });
  try {
    expect(tree.root.findAllByType(LiveChatOverlay)).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Hide chat' })).toHaveLength(0);
    act(() => button('Comments').props.onPress());
    act(() => jest.advanceTimersByTime(5000));
    expect(tree.root.findByType(LiveChatOverlay).props).toMatchObject({ room: 'stream:7', positionSeconds: 8 });
    act(() => button('Tip').props.onPress());
    expect(tree.root.findByType(TipSheet).props.recipient).toBe('creator');
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Pause' })).toHaveLength(0);
    act(() => mockRemote({ eventType: 'playPause' }));
    pressBack();
    expect(tree.root.findAllByType(TipSheet)).toHaveLength(0);
    expect(tree.root.findAllByType(LiveChatOverlay)).toHaveLength(1);
    pressBack();
    expect(tree.root.findAllByType(LiveChatOverlay)).toHaveLength(0);
    expect(button('Back').type).toBe(Focusable);
    mockNav.isFocused.mockReturnValue(false);
    act(() => mockRemote({ eventType: 'playPause' }));
    expect(mockPlayer.pause).not.toHaveBeenCalled();
    expect(requestTip).not.toHaveBeenCalled();
  } finally {
    act(() => tree.unmount());
    back.mockRestore();
    jest.useRealTimers();
  }
});

it('answers the skip and play buttons on the remote', () => {
  mockNav.isFocused.mockReturnValue(true);
  let tree: ReturnType<typeof create>;
  act(() => { tree = create(<PlayerScreen />); });
  try {
    act(() => mockRemote({ eventType: 'fastForward' }));
    act(() => mockRemote({ eventType: 'rewind' }));
    expect(mockPlayer.seekBy.mock.calls).toEqual([[10], [-10]]);
    act(() => mockRemote({ eventType: 'play' }));
    expect(mockPlayer.pause).not.toHaveBeenCalled();
    act(() => mockRemote({ eventType: 'pause' }));
    expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
  } finally {
    act(() => tree.unmount());
  }
});
