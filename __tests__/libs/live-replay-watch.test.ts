/**
 * Mirrors the web app's src/lib/live-replay-watch.test.ts: delayed readiness,
 * terminal outcomes, transient errors, background/resume and teardown.
 */
import { replayInfo, replayRecheckDelay, REPLAY_WAIT_MS } from '../../libs/live-replay';
import { createReplayWatcher } from '../../libs/live-replay-watch';

const ENDED = { status: 'ENDED', endedAt: new Date(0).toISOString() };
const pending = { ...ENDED, recording: { status: 'processing' } };
const ready = { ...ENDED, recording: { status: 'ready', url: 'https://cdn.example/replay.mp4', truncated: true, durationSec: 401 } };

describe('replayInfo', () => {
  const now = 60_000;
  it('treats missing metadata as pending, not disabled', () => {
    expect(replayInfo({ status: 'ENDED', endedAt: new Date(0).toISOString() }, { now }).phase).toBe('pending');
    expect(replayInfo(undefined, { now }).phase).toBe('pending');
  });
  it('reads terminal outcomes', () => {
    expect(replayInfo({ ...ENDED, recording: { status: 'disabled' } }, { now }).phase).toBe('none');
    expect(replayInfo({ ...ENDED, recording: { status: 'skipped' } }, { now }).phase).toBe('none');
    expect(replayInfo({ ...ENDED, recording: { status: 'failed' } }, { now }).phase).toBe('failed');
  });
  it('keeps the partial flag and duration of a ready replay', () => {
    expect(replayInfo(ready, { now })).toEqual({ phase: 'ready', url: 'https://cdn.example/replay.mp4', truncated: true, durationSec: 401 });
  });
  it('never accepts the dead live ladder as a replay', () => {
    const hls = 'https://live.example/hls/abc/index.m3u8';
    expect(replayInfo({ ...ENDED, recording: { status: 'ready', url: hls } }, { now }).phase).toBe('pending');
    const same = 'https://live.example/stream.mp4';
    expect(replayInfo({ ...ENDED, recording: { status: 'ready', url: same } }, { now, liveUrls: [same] }).phase).toBe('pending');
    expect(replayInfo({ ...ENDED, recording: { status: 'ready', url: 'http://insecure/x.mp4' } }, { now }).phase).toBe('pending');
  });
  it('stops promising a replay for old streams', () => {
    expect(replayInfo(pending, { now: REPLAY_WAIT_MS + 1 }).phase).toBe('expired');
    expect(replayInfo({ recording: undefined, startedAt: new Date(0).toISOString() }, { now: 25 * 3600_000 }).phase).toBe('expired');
  });
  it('backs off to a ceiling', () => {
    expect(replayRecheckDelay(0)).toBeLessThan(replayRecheckDelay(3));
    expect(replayRecheckDelay(50)).toBe(45_000);
  });
});

describe('createReplayWatcher', () => {
  let foreground = true;
  let resume: (() => void) | undefined;
  const fetchStream = jest.fn<Promise<unknown>, [string]>();
  const make = () => createReplayWatcher({
    fetchStream,
    isForeground: () => foreground,
    onResume: callback => { resume = callback; return () => { resume = undefined; }; },
  });
  beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(0); foreground = true; resume = undefined; fetchStream.mockReset(); });
  afterEach(() => jest.useRealTimers());

  it('resolves a replay that lands 6m41s after the end, then stops', async () => {
    const watcher = make();
    fetchStream.mockImplementation(async () => (Date.now() >= 401_000 ? ready : pending));
    const seen: unknown[] = [];
    watcher.watch('10660', stream => seen.push(stream), 0);
    await jest.advanceTimersByTimeAsync(450_000);
    expect(seen.at(-1)).toBe(ready);
    expect(watcher.activeCount()).toBe(0);
    expect(watcher.settled('10660')).toBe(ready);
    const calls = fetchStream.mock.calls.length;
    await jest.advanceTimersByTimeAsync(600_000);
    expect(fetchStream.mock.calls.length).toBe(calls);
    expect(resume).toBeUndefined();
  });

  it('shares one loop between cards showing the same post', async () => {
    const watcher = make();
    fetchStream.mockResolvedValue(pending);
    watcher.watch('1', () => {}, 0);
    watcher.watch('1', () => {}, 0);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(fetchStream).toHaveBeenCalledTimes(1);
  });

  it.each([['disabled', 'none'], ['skipped', 'none'], ['failed', 'failed']])('stops on %s', async status => {
    const watcher = make();
    fetchStream.mockResolvedValue({ ...ENDED, recording: { status } });
    const listener = jest.fn();
    watcher.watch('2', listener, 0);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(watcher.activeCount()).toBe(0);
  });

  it('keeps going through transient errors', async () => {
    const watcher = make();
    fetchStream.mockRejectedValueOnce(new Error('503')).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ready);
    const listener = jest.fn();
    watcher.watch('3', listener, 0);
    await jest.advanceTimersByTimeAsync(5_000 + 10_000 + 15_000);
    expect(listener).toHaveBeenCalledWith(ready, { expired: false });
  });

  it('pauses while hidden and checks at once on resume', async () => {
    const watcher = make();
    fetchStream.mockResolvedValue(pending);
    foreground = false;
    watcher.watch('4', () => {}, 0);
    await jest.advanceTimersByTimeAsync(120_000);
    expect(fetchStream).not.toHaveBeenCalled();
    foreground = true;
    fetchStream.mockResolvedValue(ready);
    resume?.();
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchStream).toHaveBeenCalledTimes(1);
    expect(watcher.activeCount()).toBe(0);
  });

  it('drops a response that arrives after the last card left', async () => {
    const watcher = make();
    let answer: (value: unknown) => void = () => {};
    fetchStream.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    const listener = jest.fn();
    const leave = watcher.watch('5', listener, 0);
    await jest.advanceTimersByTimeAsync(5_000);
    leave();
    answer(ready);
    await jest.advanceTimersByTimeAsync(0);
    expect(listener).not.toHaveBeenCalled();
    expect(watcher.activeCount()).toBe(0);
    expect(watcher.settled('5')).toBeUndefined();
  });

  it('gives up when the wait window closes', async () => {
    const watcher = make();
    fetchStream.mockResolvedValue(pending);
    const listener = jest.fn();
    watcher.watch('6', listener, 0);
    await jest.advanceTimersByTimeAsync(REPLAY_WAIT_MS + 60_000);
    expect(listener).toHaveBeenLastCalledWith(undefined, { expired: true });
    expect(watcher.activeCount()).toBe(0);
    expect(fetchStream.mock.calls.length).toBeLessThan(50);
  });
});
