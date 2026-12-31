import React from 'react';
import { act, render } from '@testing-library/react-native';
import LiveMiniPlayerHost from '../../components/LiveViewer/LiveMiniPlayer';
import { closeLiveMini, getLiveMini, openLiveMini } from '../../libs/live-mini';

const mockPlayer = {
  playing: false, status: 'loading', currentTime: 0, muted: true, staysActiveInBackground: false,
  play: jest.fn(), pause: jest.fn(), replace: jest.fn(), addListener: () => ({ remove: () => {} }),
};
let mockPicture = true;
const mockWhep = jest.fn((options: { enabled: boolean }) => ({
  stream: options.enabled ? {} : null, hasPicture: options.enabled && mockPicture, onPicture: () => {},
}));

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s, absoluteFill: {}, absoluteFillObject: {} },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'View' }, Easing: { bezier: () => 0, in: () => 0 }, runOnJS: (f: unknown) => f,
  useAnimatedStyle: () => ({}), useReducedMotion: () => true, useSharedValue: (value: unknown) => ({ value }),
  withSpring: (n: number) => n, withTiming: (n: number) => n,
}));
jest.mock('react-native-gesture-handler', () => {
  const pan: Record<string, unknown> = {};
  for (const step of ['minDistance', 'onStart', 'onUpdate', 'onEnd']) pan[step] = () => pan;
  return { GestureDetector: 'View', Gesture: { Pan: () => pan } };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-video', () => ({ isPictureInPictureSupported: () => false, VideoView: 'VideoView' }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' }));
jest.mock('../../components/common/LiveDot', () => ({ LiveDot: 'View' }));
jest.mock('../../components/common/Avatar', () => 'View');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/LiveViewer/LiveWebRtcView', () => 'LiveWebRtcView');
jest.mock('../../services/live.service', () => ({ getLiveStream: jest.fn(() => Promise.resolve({})) }));
jest.mock('../../hooks/useLiveEnded', () => ({ useLiveEnded: () => false }));
jest.mock('../../hooks/useLivePaused', () => ({ useLivePaused: () => false }));
jest.mock('../../hooks/useWhepStream', () => ({ useWhepStream: (options: { enabled: boolean }) => mockWhep(options) }));
jest.mock('../../libs/network-online', () => ({ isOfflineNow: () => false, onBackOnline: () => () => {} }));
jest.mock('../../libs/jsx/tone', () => ({ KeepDarkScope: 'View' }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => null }));
jest.mock('../../context/WebSocketContext', () => ({ useWebSocket: () => ({ coreConnected: false }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({}) }));
jest.mock('../../context/StageContext', () => ({ useStages: () => ({}) }));
jest.mock('../../theme/skins', () => ({}));
jest.mock('../../libs/audioFocus', () => ({ requestAudioFocus: jest.fn(), releaseAudioFocus: jest.fn() }));
jest.mock('../../libs/visualActivity', () => ({ useCallInProgress: () => false, visualActivity: { isCallBusy: () => false } }));
jest.mock('../../libs/stream-presence', () => ({}));
jest.mock('../../libs/sharedLivePlayer', () => ({ useSharedLivePlayer: () => mockPlayer }));
const mockReady = jest.fn((_url: string) => Promise.resolve(true));
const mockKeep = jest.fn((_url: string) => () => {});
jest.mock('../../libs/liveLightCopy', () => ({
  isLightCopyUrl: (url: string) => url.includes('-lo/'),
  keepLightCopy: (url: string) => mockKeep(url), waitForLightCopy: (url: string) => mockReady(url),
}));
jest.mock('../../libs/live-source', () => ({ pendingLiveSource: () => undefined }));
jest.mock('../../libs/pictureInPicture', () => ({ isPictureInPicturePlayer: () => false }));
jest.mock('../../libs/in-app-video-mini', () => ({ closeInAppVideoMini: jest.fn() }));
jest.mock('../../libs/toast', () => ({}));

const open = (extra: object) => {
  openLiveMini({
    streamId: 's1', url: 'https://x/a.m3u8', title: 'Live', host: '@a', params: {}, mode: 'video',
    countsAsViewer: false, webrtc: { playbackId: 'p', provider: 'mediamtx' }, ...extra,
  });
  return render(<LiveMiniPlayerHost />);
};
const bridging = () => mockWhep.mock.calls.at(-1)![0].enabled;
/** Seconds pass; `moving` says whether the window's own player gets anywhere. */
const pass = (seconds: number, moving: boolean) => {
  for (let i = 0; i < seconds; i++) act(() => {
    mockPlayer.playing = moving;
    if (moving) mockPlayer.currentTime += 1;
    jest.advanceTimersByTime(1000);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  mockPicture = true;
  mockWhep.mockClear();
  Object.assign(mockPlayer, { playing: false, currentTime: 0, muted: true });
});
afterEach(() => { act(() => closeLiveMini()); jest.useRealTimers(); });

it('keeps the picture and sound the viewer had while its own player only loads', () => {
  open({ webrtcOnScreen: true });
  pass(1, true);
  pass(20, false);
  expect(bridging()).toBe(true);
  expect(mockPlayer.muted).toBe(true);
});

it('hands over once its own player runs steadily, then takes the live back if that stops', () => {
  open({ webrtcOnScreen: true });
  pass(7, true);
  expect(bridging()).toBe(false);
  expect(mockPlayer.muted).toBe(false);
  pass(6, false);
  expect(bridging()).toBe(true);
  expect(mockPlayer.muted).toBe(true);
});

it('leaves WebRTC alone for a viewer whose own player already runs', () => {
  open({ webrtcOnScreen: false });
  pass(10, true);
  expect(mockWhep.mock.calls.some(([options]) => options.enabled)).toBe(false);
  expect(bridging()).toBe(false);
  expect(mockPlayer.muted).toBe(false);
});

const full = 'https://x/abc/index.m3u8';
const light = 'https://x/abc-lo/index.m3u8';
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

it('keeps the light copy running for a weak line', () => {
  open({ url: light, otherUrl: full });
  expect(mockKeep).toHaveBeenCalledWith(light);
  pass(20, true);
  expect(getLiveMini()?.url).toBe(light);
});

it('moves to the light copy when the full stream gives no picture', async () => {
  mockPicture = false;
  open({ url: full, otherUrl: light });
  pass(9, false);
  await settle();
  expect(mockReady).toHaveBeenCalledWith(light);
  expect(getLiveMini()?.url).toBe(light);
  expect(getLiveMini()?.otherUrl).toBe(full);
});

it('goes back to the full stream when the light copy stops', async () => {
  mockPicture = false;
  open({ url: light, otherUrl: full });
  pass(9, false);
  await settle();
  expect(getLiveMini()?.url).toBe(full);
});

it('stays put while the live over WebRTC carries the picture', async () => {
  open({ url: full, otherUrl: light, webrtcOnScreen: true });
  pass(12, false);
  await settle();
  expect(getLiveMini()?.url).toBe(full);
});
