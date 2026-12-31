import { act, renderHook } from '@testing-library/react-native';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { visualActivity } from '../../libs/visualActivity';
import { useWhepStream } from '../../hooks/useWhepStream';
import { subscribeToWhep } from '../../libs/whep';
import { rememberWhepSilent } from '../../libs/whep-memory';

let appStateListener: (state: AppStateStatus) => void;
jest.mock('../../libs/liveViewerAudio', () => ({ holdViewerAudio: () => () => {} }));
jest.mock('../../libs/live-ingest', () => ({ whepEndpointFor: () => 'https://example.test/live/whep' }));
jest.mock('../../libs/whep', () => ({ subscribeToWhep: jest.fn() }));
jest.mock('../../libs/whep-memory', () => ({
  forgetWhepSilent: jest.fn(),
  isRealPicture: () => true,
  rememberWebRtcBlocked: jest.fn(),
  rememberWhepSilent: jest.fn(),
  webRtcRecentlyBlocked: () => false,
  whepRecentlySilent: () => false,
}));

const subscribe = jest.mocked(subscribeToWhep);
const broadcast = { playbackId: 'live', provider: 'mediamtx' } as const;
const session = (): Awaited<ReturnType<typeof subscribeToWhep>> => ({
  stream: { getAudioTracks: () => [] } as unknown as Awaited<ReturnType<typeof subscribeToWhep>>['stream'],
  stop: jest.fn().mockResolvedValue(undefined),
  framesDecoded: jest.fn().mockResolvedValue(1),
});

beforeEach(() => {
  subscribe.mockReset();
  jest.mocked(rememberWhepSilent).mockClear();
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    appStateListener = listener as typeof appStateListener;
    return { remove: jest.fn() };
  });
});
afterEach(() => jest.restoreAllMocks());

it('cancels a pending attempt on blur and keeps its late answer out of the next visit', async () => {
  const old = session();
  const current = session();
  let finishOld!: (value: typeof old) => void;
  subscribe
    .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
    .mockResolvedValueOnce(current);
  const viewer = renderHook<ReturnType<typeof useWhepStream>, { focused: boolean }>(
    ({ focused }) => useWhepStream({ enabled: true, focused, stream: broadcast }),
    { initialProps: { focused: true } },
  );
  await act(async () => {});
  expect(subscribe).toHaveBeenCalledTimes(1);
  viewer.rerender({ focused: false });
  expect(subscribe.mock.calls[0][0].signal?.aborted).toBe(true);
  expect(viewer.result.current.suspended).toBe(true);
  await act(async () => viewer.rerender({ focused: true }));
  expect(viewer.result.current.stream).toBe(current.stream);
  await act(async () => finishOld(old));
  expect(old.stop).toHaveBeenCalledTimes(1);
  expect(viewer.result.current.stream).toBe(current.stream);
  expect(rememberWhepSilent).not.toHaveBeenCalled();
});

it('starts fresh when iOS returns from the background and ignores brief inactivity', async () => {
  const first = session();
  const resumed = session();
  subscribe.mockResolvedValueOnce(first).mockResolvedValueOnce(resumed);
  const viewer = renderHook(() => useWhepStream({ enabled: true, stream: broadcast }));
  await act(async () => {});
  expect(viewer.result.current.stream).toBe(first.stream);
  act(() => appStateListener('inactive'));
  expect(viewer.result.current.stream).toBe(first.stream);
  act(() => appStateListener('background'));
  expect(viewer.result.current.stream).toBeNull();
  expect(subscribe.mock.calls[0][0].signal?.aborted).toBe(true);
  await act(async () => appStateListener('active'));
  expect(viewer.result.current.stream).toBe(resumed.stream);
  expect(subscribe).toHaveBeenCalledTimes(2);
});

it('drops the audience connection during a local broadcast and can listen again after it', async () => {
  const previous = session();
  const resumed = session();
  subscribe.mockResolvedValueOnce(previous).mockResolvedValueOnce(resumed);
  const viewer = renderHook(() => useWhepStream({ enabled: true, stream: broadcast }));
  await act(async () => {});
  expect(viewer.result.current.stream).toBe(previous.stream);
  let release!: () => void;
  act(() => { release = visualActivity.holdLivePublisher(); });
  try {
    expect(viewer.result.current.stream).toBeNull();
    expect(viewer.result.current.suspended).toBe(true);
    expect(previous.stop).toHaveBeenCalledTimes(1);
    expect(rememberWhepSilent).not.toHaveBeenCalled();
    await act(async () => { release(); });
    expect(viewer.result.current.stream).toBe(resumed.stream);
  } finally {
    viewer.unmount();
    release();
  }
});

describe('leaving the app with a live that floats', () => {
  const open = async (frames: jest.Mock) => {
    const live = { ...session(), framesDecoded: frames };
    subscribe.mockResolvedValue(live);
    const refused = jest.fn();
    const viewer = renderHook(() => useWhepStream({ enabled: true, stream: broadcast, canFloat: () => true, onFloatRefused: refused }));
    await act(async () => {});
    act(() => viewer.result.current.onPicture({ width: 1280, height: 720 }));
    return { viewer, refused, live };
  };
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('keeps the same picture while the window is up, and lets go once it is closed', async () => {
    let shown = 0;
    let moving = true;
    const { viewer, refused, live } = await open(jest.fn(async () => (moving ? (shown += 10) : shown)));
    act(() => appStateListener('background'));
    await pass(20_000);
    expect(viewer.result.current.stream).toBe(live.stream);
    // Back in the app: nothing reconnects.
    await act(async () => appStateListener('active'));
    expect(viewer.result.current.stream).toBe(live.stream);
    expect(subscribe).toHaveBeenCalledTimes(1);
    act(() => appStateListener('background'));
    await pass(3_000);
    moving = false;
    await pass(11_000);
    expect(viewer.result.current.stream).toBeNull();
    expect(refused).not.toHaveBeenCalled();
    viewer.unmount();
  });

  it('hands the sound over when no window came up', async () => {
    const { viewer, refused } = await open(jest.fn(async () => 40));
    act(() => appStateListener('background'));
    await pass(2_100);
    expect(refused).toHaveBeenCalledTimes(1);
    expect(viewer.result.current.stream).toBeNull();
    viewer.unmount();
  });
});
