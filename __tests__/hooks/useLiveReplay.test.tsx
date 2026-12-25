/**
 * Ended live posts: "Preparing replay…" until the capture is ready, then the
 * replay, in the same card. Covers ended-on-entry, ending in place, recycled
 * rows, background/resume, terminal outcomes and teardown.
 */
import { act, renderHook } from '@testing-library/react-native';
import { createReplayWatcher } from '../../libs/live-replay-watch';
import { __setLiveReplayWatcher, replayLabel, useLiveReplay } from '../../hooks/useLiveReplay';

jest.mock('../../services/nft.service', () => ({ getNFT: jest.fn() }));

const fetchStream = jest.fn<Promise<unknown>, [string]>();
let foreground = true;
let resume: (() => void) | undefined;
const processing = () => ({ status: 'ENDED', endedAt: new Date().toISOString(), recording: { status: 'processing' } });
const ready = { status: 'ENDED', recording: { status: 'ready', url: 'https://cdn.example/r.mp4', truncated: true } };

beforeEach(() => {
  jest.useFakeTimers();
  foreground = true;
  fetchStream.mockReset();
  __setLiveReplayWatcher(createReplayWatcher({
    fetchStream,
    isForeground: () => foreground,
    onResume: callback => { resume = callback; return () => { resume = undefined; }; },
  }));
});
afterEach(() => { jest.useRealTimers(); __setLiveReplayWatcher(undefined); });

it('is null while the stream is live (ordinary card, no requests)', () => {
  const { result } = renderHook(() => useLiveReplay({ tokenId: '1', stream: {}, ended: false }));
  expect(result.current).toBeNull();
  expect(fetchStream).not.toHaveBeenCalled();
});

it('swaps in the replay once it is ready', async () => {
  fetchStream.mockResolvedValueOnce(processing()).mockResolvedValue(ready);
  const { result } = renderHook(() => useLiveReplay({ tokenId: '1', stream: processing(), ended: true }));
  expect(result.current?.phase).toBe('pending');
  await act(() => jest.advanceTimersByTimeAsync(5_000));
  expect(result.current?.phase).toBe('pending');
  await act(() => jest.advanceTimersByTimeAsync(10_000));
  expect(result.current).toMatchObject({ phase: 'ready', url: 'https://cdn.example/r.mp4', truncated: true });
});

it('starts waiting when the stream ends in place, even with a stale record', async () => {
  fetchStream.mockResolvedValue(ready);
  const stale = { status: 'LIVE', updatedAt: new Date(Date.now() - 3 * 3600_000).toISOString() };
  const { result, rerender } = renderHook(({ ended }: { ended: boolean }) => useLiveReplay({ tokenId: '2', stream: stale, ended }), { initialProps: { ended: false } });
  rerender({ ended: true });
  expect(result.current?.phase).toBe('pending');
  await act(() => jest.advanceTimersByTimeAsync(5_000));
  expect(result.current?.phase).toBe('ready');
});

it('does not carry one post\u2019s answer into a recycled row', async () => {
  fetchStream.mockImplementation(async id => (id === 'a' ? ready : processing()));
  const { result, rerender } = renderHook(({ id }: { id: string }) => useLiveReplay({ tokenId: id, stream: processing(), ended: true }), { initialProps: { id: 'a' } });
  await act(() => jest.advanceTimersByTimeAsync(5_000));
  expect(result.current?.phase).toBe('ready');
  rerender({ id: 'b' });
  expect(result.current?.phase).toBe('pending');
});

it('never plays the dead live URL', () => {
  const live = 'https://live.example/hls/x/index.m3u8';
  const { result } = renderHook(() => useLiveReplay({ tokenId: '7', stream: { status: 'ENDED', endedAt: new Date().toISOString(), recording: { status: 'ready', url: live } }, ended: true, liveUrls: [live] }));
  expect(result.current?.phase).toBe('pending');
});

it('stops checking on unmount', async () => {
  fetchStream.mockResolvedValue(processing());
  const { unmount } = renderHook(() => useLiveReplay({ tokenId: '3', stream: processing(), ended: true }));
  unmount();
  await act(() => jest.advanceTimersByTimeAsync(60_000));
  expect(fetchStream).not.toHaveBeenCalled();
  expect(resume).toBeUndefined();
});

it('waits in the background and checks on return', async () => {
  foreground = false;
  fetchStream.mockResolvedValue(ready);
  const { result } = renderHook(() => useLiveReplay({ tokenId: '4', stream: processing(), ended: true }));
  await act(() => jest.advanceTimersByTimeAsync(60_000));
  expect(fetchStream).not.toHaveBeenCalled();
  foreground = true;
  await act(async () => { resume?.(); await jest.advanceTimersByTimeAsync(0); });
  expect(result.current?.phase).toBe('ready');
});

it('labels terminal outcomes without polling', () => {
  const t = (_key: string, options?: { defaultValue: string }) => options?.defaultValue ?? '';
  const { result } = renderHook(() => useLiveReplay({ tokenId: '5', stream: { recording: { status: 'disabled' } }, ended: true }));
  expect(result.current?.phase).toBe('none');
  expect(fetchStream).not.toHaveBeenCalled();
  expect(replayLabel('pending', t)).toBe('Preparing replay…');
  expect(replayLabel('none', t)).toBe('No recording available');
  expect(replayLabel('failed', t)).toBe('Recording unavailable');
  expect(replayLabel('expired', t)).toBeUndefined();
});
