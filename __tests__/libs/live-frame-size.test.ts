import { isLiveCapture, liveFrameSize, rememberLiveShape, replayRatio } from '../../libs/live-frame-size';

const none = { width: 0, height: 0 };
const poster = { width: 720, height: 1280 };
const capture = 'https://cdn.example/live/thumbnails/6b29c6e98bdcf742e98c3b45-1797908088205.jpg';

it('uses the size stored on the stream', () => {
  expect(liveFrameSize('a1', { frameSize: { w: 1280, h: 720 } }, poster, capture)).toEqual({ width: 1280, height: 720 });
});

it('uses a capture but never an uploaded cover', () => {
  expect(isLiveCapture(capture)).toBe(true);
  expect(liveFrameSize('a2', {}, poster, capture)).toEqual(poster);
  expect(liveFrameSize('a2', {}, poster, 'https://cdn.example/live/thumbnails/cover.jpg')).toEqual(none);
  expect(liveFrameSize(null, null, none, capture)).toEqual(none);
});

const captureAt = (at: number) => `live/thumbnails/6b29c6e98bdcf742e98c3b45-${at}.jpg`;

it('prefers the shape a player already showed', () => {
  rememberLiveShape('a3', 9 / 16);
  const size = liveFrameSize('a3', { frameSize: { w: 1280, h: 720 }, thumbnail: captureAt(Date.now() - 60_000) }, none);
  expect(size.width / size.height).toBeCloseTo(9 / 16);
});

it('follows a broadcast that turned after a player last showed it', () => {
  rememberLiveShape('a4', 9 / 16);
  const stream = { frameSize: { w: 1280, h: 720 }, thumbnail: captureAt(Date.now() + 60_000) };
  expect(liveFrameSize('a4', stream, none)).toEqual({ width: 1280, height: 720 });
});

it('reads the size a replay plays at', () => {
  expect(replayRatio({ recording: { size: { w: 1600, h: 900 } } })).toBeCloseTo(16 / 9);
  expect(replayRatio({ recording: { size: null } })).toBeNull();
  expect(replayRatio(undefined)).toBeNull();
});
