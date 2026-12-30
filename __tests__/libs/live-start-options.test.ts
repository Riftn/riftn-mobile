import { LIVE_BUFFER_OPTIONS } from '../../libs/videoBuffering';
import { playerErrorCode } from '../../libs/playback-recovery';

// With the wait off, AVPlayer tries to start a live once, before any of it
// has arrived, and then sits on the first frame for good.
it('lets AVPlayer wait for a live instead of giving up on its first try', () => {
  expect(LIVE_BUFFER_OPTIONS.waitsToMinimizeStalling).toBe(true);
});

it('reports what the player said without the address it was playing', () => {
  expect(playerErrorCode('The operation could not be completed. (CoreMediaErrorDomain error -12938 - HTTP 404: File Not Found)')).toBe('-12938');
  expect(playerErrorCode('Cannot open https://live.example.org/v-abc/index.m3u8?session=1 right now')).toBe('Cannot open right now');
  expect(playerErrorCode(undefined)).toBeUndefined();
});
