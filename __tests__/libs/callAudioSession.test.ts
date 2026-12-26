const mockSetMode = jest.fn((_mode: unknown) => Promise.resolve());
const mockListeners: ((s: string) => void)[] = [];
jest.mock('expo-audio', () => ({ setAudioModeAsync: (m: unknown) => mockSetMode(m) }));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_: string, fn: (s: string) => void) => {
      mockListeners.push(fn);
      return { remove: () => mockListeners.splice(mockListeners.indexOf(fn), 1) };
    },
  },
}));

import { followSoundInBackground } from '../../libs/backgroundVideoAudio';
import { callHoldsAudio, holdCallAudio } from '../../libs/callAudioSession';
import { configureForPlayback, releaseBackgroundPlayback } from '../../libs/audioSession';

const recording = expect.objectContaining({ allowsRecording: true, shouldRouteThroughEarpiece: true });
const playbackOnly = expect.objectContaining({ allowsRecording: false });

function feedVideo() {
  const on: Record<string, (() => void)[]> = {};
  const player = {
    playing: true, muted: false, volume: 1, showNowPlayingNotification: false, staysActiveInBackground: false,
    addListener: (name: string, fn: () => void) => { (on[name] ??= []).push(fn); return { remove: () => {} }; },
    stop: () => { player.playing = false; on.playingChange.forEach(fn => fn()); },
  };
  return player;
}

beforeEach(() => { jest.useFakeTimers(); mockSetMode.mockClear(); });
afterEach(() => { jest.useRealTimers(); });

it('never lets a feed video take the sound a few seconds into a call', async () => {
  const video = feedVideo();
  followSoundInBackground(video as never);
  await jest.advanceTimersByTimeAsync(0);
  video.stop();
  expect(video.showNowPlayingNotification).toBe(true);

  const hold = holdCallAudio(() => {}, () => false);
  expect(video.showNowPlayingNotification).toBe(false);
  mockSetMode.mockClear();
  await jest.advanceTimersByTimeAsync(10_000);
  expect(mockSetMode).not.toHaveBeenCalled();
  hold.release();
});

it('ignores playback writes during a call and hands the session back after it', async () => {
  const hold = holdCallAudio(() => {}, () => false);
  expect(callHoldsAudio()).toBe(true);
  await configureForPlayback();
  await releaseBackgroundPlayback();
  expect(mockSetMode).not.toHaveBeenCalled();

  hold.release();
  hold.release();
  expect(callHoldsAudio()).toBe(false);
  await jest.advanceTimersByTimeAsync(1500);
  expect(mockSetMode).toHaveBeenCalledTimes(1);
  expect(mockSetMode).toHaveBeenLastCalledWith(playbackOnly);
});

it('puts recording and the route back when the sound strays, without looping', async () => {
  const route = jest.fn();
  const hold = holdCallAudio(route, () => false);
  hold.strayed();
  await jest.advanceTimersByTimeAsync(0);
  expect(mockSetMode).toHaveBeenCalledTimes(1);
  expect(mockSetMode).toHaveBeenLastCalledWith(recording);
  expect(route).toHaveBeenCalledTimes(1);

  hold.strayed();
  expect(mockSetMode).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(2500);
  hold.strayed();
  expect(mockSetMode).toHaveBeenCalledTimes(2);
  hold.release();
});

it('checks the session once when the app comes back during a call', async () => {
  const route = jest.fn();
  const hold = holdCallAudio(route, () => false);
  mockListeners.forEach(fn => fn('background'));
  await jest.advanceTimersByTimeAsync(1000);
  expect(mockSetMode).not.toHaveBeenCalled();
  mockListeners.forEach(fn => fn('active'));
  await jest.advanceTimersByTimeAsync(700);
  expect(mockSetMode).toHaveBeenCalledTimes(1);
  expect(route).toHaveBeenCalledTimes(1);
  hold.release();
});

it('keeps the session on the speaker while Speaker is on, and on the ear once it is off', async () => {
  let speaker = true;
  const hold = holdCallAudio(() => {}, () => speaker);
  hold.restore();
  expect(mockSetMode).toHaveBeenLastCalledWith(expect.objectContaining({ allowsRecording: true, shouldRouteThroughEarpiece: false }));
  speaker = false;
  hold.restore();
  expect(mockSetMode).toHaveBeenLastCalledWith(recording);
  hold.release();
});
