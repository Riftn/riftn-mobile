jest.mock('expo-image', () => ({ Image: { loadAsync: jest.fn() } }));

import { isLiveCapture, liveFrameSize } from '../../libs/live-frame-size';
import { rememberVideoAspect } from '../../hooks/useMediaAspect';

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

it('prefers the shape a player already showed', () => {
  rememberVideoAspect('live:a3', 9 / 16);
  const size = liveFrameSize('a3', { frameSize: { w: 1280, h: 720 } }, none);
  expect(size.width / size.height).toBeCloseTo(9 / 16);
});
