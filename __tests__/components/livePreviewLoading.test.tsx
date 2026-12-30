import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import LiveFeedPreview from '../../components/common/LiveFeedPreview';
import { replayDisplayAspect } from '../../libs/video-display-aspect';
import { visualActivity } from '../../libs/visualActivity';
import { setFeedScrolling } from '../../libs/scrollActivity';

jest.mock('../../components/covers/EntityCover', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
  // The shared player's stall watch is Android's; live-settle-behind-edge tests it.
  Platform: { OS: 'ios' },
}));

let mockStatus = 'loading';
const mockPlayingListeners = new Set<() => void>();
const mockPlayer = {
  availableVideoTracks: [{ size: { width: 720, height: 1280 } }],
  currentTime: 0, play: jest.fn(), pause: jest.fn(), release: jest.fn(), status: 'loading',
  replaceAsync: jest.fn(async (_source: unknown) => {}),
  addListener: jest.fn((_event: string, listener: (event?: unknown) => void) => {
    mockPlayingListeners.add(listener);
    return { remove: () => mockPlayingListeners.delete(listener) };
  }),
};
jest.mock('expo', () => ({ useEvent: () => ({ status: mockStatus }) }));
jest.mock('expo-video', () => ({
  useVideoPlayer: (_url: string, setup: (p: unknown) => void) => { setup(mockPlayer); return mockPlayer; },
  createVideoPlayer: () => mockPlayer,
  VideoView: (props: any) => require('react').createElement(require('react-native').View, { ...props, testID: 'live-video' }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined) }));
jest.mock('../../components/LiveViewer/LiveBufferRing', () => () => require('react').createElement(require('react-native').View, { testID: 'live-loader' }));
jest.mock('../../components/common/SmartImage', () => () => null);
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../components/common/MediaControlGlyph', () => ({ MediaControlIcon: () => null }));
jest.mock('../../hooks/useStreamPresence', () => ({ useStreamPresence: jest.fn() }));
jest.mock('../../hooks/useLivePaused', () => ({ useLivePaused: (_id: string, status: string) => status === 'PAUSED' }));
let mockVolumeKey: ((direction: string) => void) | null = null;
jest.mock('../../modules/media-bridge', () => ({ addVolumeKeyListener: (fn: (direction: string) => void) => { mockVolumeKey = fn; return () => { mockVolumeKey = null; }; } }));
let mockEnded = false;
jest.mock('../../hooks/useLiveEnded', () => ({ useLiveEnded: () => mockEnded }));
jest.mock('../../libs/video-display-aspect', () => ({ replayDisplayAspect: jest.fn(), videoQuarterTurn: jest.fn() }));

describe('live preview loading feedback', () => {
  beforeEach(() => { jest.useFakeTimers(); mockStatus = 'loading'; mockEnded = false; });
  afterEach(() => {
    act(() => { visualActivity.setCall(false, false); jest.advanceTimersByTime(250); });
    jest.useRealTimers();
  });

  it('sizes a visible portrait cover without starting a player and ignores recycled cards', async () => {
    const measure = jest.mocked(replayDisplayAspect);
    let finish!: (ratio: number) => void;
    measure.mockReturnValueOnce(new Promise<number>(resolve => { finish = resolve; })).mockResolvedValueOnce(9 / 16);
    const onStreamAspect = jest.fn();
    const props = { active: false, replay: true, thumbnail: 'https://example.com/wide.jpg', onStreamAspect };
    const view = render(<LiveFeedPreview {...props} url="one" />);
    act(() => jest.advanceTimersByTime(200));
    expect(measure).not.toHaveBeenCalled();
    view.rerender(<LiveFeedPreview {...props} measureCover url="one" />);
    act(() => jest.advanceTimersByTime(150));
    expect(measure).toHaveBeenCalledWith('one');
    view.rerender(<LiveFeedPreview {...props} measureCover url="two" />);
    await act(async () => { finish(16 / 9); jest.advanceTimersByTime(150); });
    expect(onStreamAspect).toHaveBeenCalledTimes(1);
    expect(onStreamAspect).toHaveBeenCalledWith('two', 9 / 16);
    expect(view.queryByTestId('live-video')).toBeNull();
  });

  it('reports the portrait track to the feed and follows a rotation on air', () => {
    const url = 'https://example.com/portrait.m3u8';
    const onStreamAspect = jest.fn();
    render(<LiveFeedPreview url={url} active onStreamAspect={onStreamAspect} />);
    act(() => jest.advanceTimersByTime(400));
    expect(onStreamAspect).toHaveBeenLastCalledWith(url, 9 / 16);
    const change = mockPlayer.addListener.mock.calls.find(([event]) => event === 'videoTrackChange')![1];
    act(() => { change({ videoTrack: { size: { width: 1280, height: 720 } } }); });
    expect(onStreamAspect).toHaveBeenLastCalledWith(url, 16 / 9);
  });

  it('goes quiet the moment a page opens over a story, and is back with its sound after it', () => {
    const player = mockPlayer as typeof mockPlayer & { muted?: boolean };
    visualActivity.setStoryViewerOpen(true);
    const view = render(<LiveFeedPreview inStory sound url="https://example.com/tv.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(player.muted).toBe(false);
    mockPlayer.pause.mockClear();
    view.rerender(<LiveFeedPreview inStory sound url="https://example.com/tv.m3u8" active={false} />);
    expect(mockPlayer.pause).toHaveBeenCalled();
    mockPlayer.play.mockClear();
    view.rerender(<LiveFeedPreview inStory sound url="https://example.com/tv.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(mockPlayer.play).toHaveBeenCalled();
    expect(player.muted).toBe(false);
    visualActivity.setStoryViewerOpen(false);
  });

  it('waits for a rendered frame, returns on buffering, and clears on error', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    expect(view.queryByTestId('live-video')).toBeNull();
    act(() => jest.advanceTimersByTime(400));
    expect(view.queryByTestId('live-loader')).toBeNull();
    act(() => jest.advanceTimersByTime(650));
    expect(view.getByTestId('live-loader')).toBeTruthy();
    mockStatus = 'readyToPlay';
    fireEvent(view.getByTestId('live-video'), 'firstFrameRender');
    expect(view.queryByTestId('live-loader')).toBeNull();
    mockStatus = 'loading';
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" active label="Live" />);
    act(() => { mockPlayer.currentTime += 1; jest.advanceTimersByTime(650); });
    expect(view.queryByTestId('live-loader')).toBeNull();
    act(() => jest.advanceTimersByTime(650));
    expect(view.getByTestId('live-loader')).toBeTruthy();
    mockStatus = 'error';
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" active label="Unavailable" />);
    expect(view.queryByTestId('live-loader')).toBeNull();
  });

  it('opens the post on any tap and offers only the corner speaker, like a video preview', () => {
    const onPress = jest.fn();
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active onPress={onPress} />);
    act(() => jest.advanceTimersByTime(400));
    expect(view.queryByLabelText('audioPost.pause')).toBeNull();
    mockPlayer.pause.mockClear();
    fireEvent.press(view.getByLabelText('stages.liveNow'), { stopPropagation: () => {} });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(mockPlayer.pause).not.toHaveBeenCalled();
    fireEvent.press(view.getByLabelText('common.unmute'), { stopPropagation: () => {} });
    expect((mockPlayer as { muted?: boolean }).muted).toBe(false);
    fireEvent.press(view.getByLabelText('common.mute'), { stopPropagation: () => {} });
    expect((mockPlayer as { muted?: boolean }).muted).toBe(true);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('turns the sound on when volume up is pressed over a playing live, and leaves a stopped one silent', () => {
    const player = mockPlayer as typeof mockPlayer & { muted?: boolean; playing?: boolean };
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(player.muted).toBe(true);
    player.playing = false;
    act(() => mockVolumeKey?.('up'));
    expect(player.muted).toBe(true);
    player.playing = true;
    act(() => mockVolumeKey?.('down'));
    expect(player.muted).toBe(true);
    act(() => mockVolumeKey?.('up'));
    expect(player.muted).toBe(false);
    expect(view.getByLabelText('common.mute')).toBeTruthy();
    view.unmount();
    expect(mockVolumeKey).toBeNull();
    player.playing = undefined;
  });

  it('tells the card when the room ends the broadcast, once', () => {
    const onEnded = jest.fn();
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" streamId="s1" active onEnded={onEnded} />);
    expect(onEnded).not.toHaveBeenCalled();
    mockEnded = true;
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" streamId="s1" active label="a" onEnded={onEnded} />);
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" streamId="s1" active label="b" onEnded={onEnded} />);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it('allocates no player or loader for an inactive card', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active={false} />);
    expect(view.queryByTestId('live-video')).toBeNull();
    expect(view.queryByTestId('live-loader')).toBeNull();
  });

  it('drops the old native playlist during grace and gets a new one when the host resumes', async () => {
    const url = "https://example.com/resuming/index.m3u8";
    const view = render(<LiveFeedPreview url={url} streamStatus="LIVE" active />);
    act(() => { jest.advanceTimersByTime(600); });
    mockPlayer.replaceAsync.mockClear();
    mockPlayer.play.mockClear();
    await act(async () => { view.rerender(<LiveFeedPreview url={url} streamStatus="PAUSED" active />); });
    expect(mockPlayer.replaceAsync).toHaveBeenCalledWith(null);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    await act(async () => { view.rerender(<LiveFeedPreview url={url} streamStatus="LIVE" active />); });
    expect(mockPlayer.replaceAsync).toHaveBeenLastCalledWith(url);
    expect(mockPlayer.play).toHaveBeenCalled();
  });

  it('shows the paused state instead of spinning when the broadcaster is paused', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" streamStatus="PAUSED" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(view.queryByTestId('live-loader')).toBeNull();
    expect(view.getByText('liveViewer.streamPaused')).toBeTruthy();
  });

  it('replaces an unbounded loading animation with a waiting message', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    act(() => jest.advanceTimersByTime(650));
    act(() => jest.advanceTimersByTime(12_000));
    expect(view.queryByTestId('live-loader')).toBeNull();
    expect(view.getByText('live.reconnecting')).toBeTruthy();
    mockStatus = 'readyToPlay';
    fireEvent(view.getByTestId('live-video'), 'firstFrameRender');
    expect(view.queryByText('live.reconnecting')).toBeNull();
  });

  it('pauses for a call and rejects a late native playing event until the call ends', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(view.getByTestId('live-video')).toBeTruthy();
    mockPlayer.pause.mockClear();
    act(() => visualActivity.setCall(true, true));
    expect(mockPlayer.pause).toHaveBeenCalled();
    mockPlayer.pause.mockClear();
    act(() => { mockPlayingListeners.forEach(listener => listener()); });
    expect(mockPlayer.pause).toHaveBeenCalled();
    mockPlayer.play.mockClear();
    act(() => { visualActivity.setCall(false, false); jest.advanceTimersByTime(250); });
    expect(mockPlayer.play).toHaveBeenCalled();
  });

  it('waits through a slow glide and a second swipe before starting a replay', () => {
    const owner = Symbol('feed');
    const view = render(<LiveFeedPreview url="https://example.com/replay.mp4" replay active />);
    try {
      act(() => jest.advanceTimersByTime(350));
      act(() => setFeedScrolling(true, owner));
      act(() => jest.advanceTimersByTime(900));
      expect(view.queryByTestId('live-video')).toBeNull();
      act(() => setFeedScrolling(false, owner));
      act(() => jest.advanceTimersByTime(350));
      act(() => setFeedScrolling(true, owner));
      act(() => jest.advanceTimersByTime(900));
      expect(view.queryByTestId('live-video')).toBeNull();
      act(() => setFeedScrolling(false, owner));
      act(() => jest.advanceTimersByTime(400));
      expect(view.getByTestId('live-video')).toBeTruthy();
    } finally {
      act(() => setFeedScrolling(false, owner));
    }
  });

  it('does not allocate for a live row passed during a fling', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    act(() => jest.advanceTimersByTime(200));
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" active={false} />);
    act(() => jest.advanceTimersByTime(1000));
    expect(view.queryByTestId('live-video')).toBeNull();
    expect(view.queryByTestId('live-loader')).toBeNull();
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(view.getByTestId('live-video')).toBeTruthy();
  });

  it('drops the player and says the stream ended the moment the room ends it', () => {
    const view = render(<LiveFeedPreview url="https://example.com/live.m3u8" streamId="stream-a" active />);
    act(() => jest.advanceTimersByTime(400));
    expect(view.getByTestId('live-video')).toBeTruthy();
    mockEnded = true;
    view.rerender(<LiveFeedPreview url="https://example.com/live.m3u8" streamId="stream-a" active label="Live" />);
    expect(view.queryByTestId('live-video')).toBeNull();
    expect(view.getByText('liveViewer.streamEnded')).toBeTruthy();
  });
});
