import { act, renderHook } from '@testing-library/react-native';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { inProducerRoom, ownsLivePublisher } from '../../libs/live-producer';
import { useSharedLivePlayer } from '../../libs/sharedLivePlayer';
import { visualActivity } from '../../libs/visualActivity';

jest.mock('expo-video', () => ({ createVideoPlayer: jest.fn() }));
jest.mock('../../libs/videoAudioMixing', () => ({ shareAudioWhenSilent: jest.fn() }));
jest.mock('../../libs/liveWatchMeter', () => ({ measureLiveWatch: () => () => {} }));

it('ignores another room changing state on the same socket', () => {
  const change = jest.fn();
  const receive = inProducerRoom('host', change);
  receive({ streamId: 'previous' });
  expect(change).not.toHaveBeenCalled();
  receive({ streamId: 'host' });
  expect(change).toHaveBeenCalledTimes(1);
});

it('only treats a local publisher as responsible for ending on exit', () => {
  expect(ownsLivePublisher(false, true)).toBe(false);
  expect(ownsLivePublisher(true, true)).toBe(false);
  expect(ownsLivePublisher(false, false)).toBe(false);
  expect(ownsLivePublisher(true, false)).toBe(true);
});

it('pauses a shared decoder through handoff, late playback and overlapping publishers', () => {
  jest.useFakeTimers();
  const pause = jest.fn();
  const playing = new Set<(event: { isPlaying: boolean }) => void>();
  const player = {
    pause, release: jest.fn(),
    addListener(name: string, handler: (event: { isPlaying: boolean }) => void) {
      if (name === 'playingChange') playing.add(handler);
      return { remove: () => playing.delete(handler) };
    },
  };
  jest.mocked(createVideoPlayer).mockReturnValueOnce(player as unknown as VideoPlayer);
  const viewer = renderHook(() => useSharedLivePlayer('previous'));
  viewer.unmount();
  const release = visualActivity.holdLivePublisher();
  const replacement = visualActivity.holdLivePublisher();
  try {
    expect(pause).toHaveBeenCalledTimes(1);
    expect(visualActivity.isFeedPlaybackAllowed()).toBe(false);
    release();
    release();
    playing.forEach(listener => listener({ isPlaying: true }));
    expect(pause).toHaveBeenCalledTimes(2);
    replacement();
    expect(visualActivity.isFeedPlaybackAllowed()).toBe(true);
    playing.forEach(listener => listener({ isPlaying: true }));
    expect(pause).toHaveBeenCalledTimes(2);
    act(() => { jest.advanceTimersByTime(2000); });
    expect(player.release).toHaveBeenCalledTimes(1);
    expect(playing.size).toBe(0);
  } finally {
    release();
    replacement();
    jest.useRealTimers();
  }
});
