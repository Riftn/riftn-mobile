/**
 * Watch time and buffering time of a live, added up apart so the share of a
 * visit spent frozen can be read per phone and per country.
 */
jest.mock('../../libs/analytics', () => ({ track: jest.fn() }));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { addEventListener: jest.fn() },
}));

import { AppState } from 'react-native';
import { track } from '../../libs/analytics';
import { MAX_STALL_MS, liveWatchMeter, measureLiveWatch } from '../../libs/liveWatchMeter';

describe('liveWatchMeter', () => {
  it('adds up moving time and buffering time apart', () => {
    const m = liveWatchMeter();
    m.playing(0);
    m.buffering(20_000);
    m.playing(22_000);
    expect(m.totals(60_000)).toEqual({ watch_ms: 58_000, stall_ms: 2_000, stalls: 1 });
  });

  it('counts one stall whichever of the two player events comes first', () => {
    const statusFirst = liveWatchMeter();
    statusFirst.playing(0);
    statusFirst.buffering(15_000);
    statusFirst.stopped(15_050, true);
    statusFirst.playing(18_000);
    expect(statusFirst.totals(30_000)).toEqual({ watch_ms: 27_000, stall_ms: 3_000, stalls: 1 });

    const stopFirst = liveWatchMeter();
    stopFirst.playing(0);
    stopFirst.stopped(15_000, false);
    stopFirst.buffering(15_050);
    stopFirst.playing(18_000);
    expect(stopFirst.totals(30_000)).toEqual({ watch_ms: 27_000, stall_ms: 2_950, stalls: 1 });
  });

  it('does not call a pause, or the load after one, a stall', () => {
    const m = liveWatchMeter();
    m.playing(0);
    m.stopped(12_000, false);
    m.buffering(40_000);
    m.playing(41_000);
    expect(m.totals(50_000)).toEqual({ watch_ms: 21_000, stall_ms: 0, stalls: 0 });
  });

  it('does not count the load before the first picture', () => {
    const m = liveWatchMeter();
    m.buffering(0);
    m.playing(3_000);
    expect(m.totals(20_000)).toEqual({ watch_ms: 17_000, stall_ms: 0, stalls: 0 });
  });

  it('caps one freeze and skips visits of a few seconds', () => {
    const long = liveWatchMeter();
    long.playing(0);
    long.buffering(12_000);
    expect(long.totals(900_000)).toEqual({ watch_ms: 12_000, stall_ms: MAX_STALL_MS, stalls: 1 });

    const short = liveWatchMeter();
    short.playing(0);
    expect(short.totals(4_000)).toBeNull();
  });
});

describe('measureLiveWatch', () => {
  const listeners = new Map<string, (event: any) => void>();
  const player: any = {
    status: 'readyToPlay',
    addListener: (name: string, fn: (event: any) => void) => {
      listeners.set(name, fn);
      return { remove: () => listeners.delete(name) };
    },
  };
  let appListener: (state: string) => void = () => undefined;
  let nowSpy: jest.SpyInstance;

  beforeEach(() => {
    (track as jest.Mock).mockClear();
    (AppState.addEventListener as jest.Mock).mockImplementation((_name: string, fn: (state: string) => void) => {
      appListener = fn;
      return { remove: jest.fn() };
    });
    nowSpy = jest.spyOn(Date, 'now');
  });
  afterEach(() => nowSpy.mockRestore());

  const at = (ms: number) => nowSpy.mockReturnValue(ms);

  it('reports the visit when the player is let go', () => {
    at(0);
    const stop = measureLiveWatch(player, 'https://live.example/abc/index.m3u8');
    listeners.get('playingChange')!({ isPlaying: true });
    at(30_000);
    player.status = 'loading';
    listeners.get('playingChange')!({ isPlaying: false });
    listeners.get('statusChange')!({ status: 'loading' });
    at(34_000);
    player.status = 'readyToPlay';
    listeners.get('playingChange')!({ isPlaying: true });
    at(60_000);
    stop();
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('live_watch', {
      watch_ms: 56_000, stall_ms: 4_000, stalls: 1, transport: 'hls', platform: 'android',
    });
  });

  it('sends what was watched when the app leaves the screen, and marks the light copy', () => {
    at(0);
    const stop = measureLiveWatch(player, 'https://live.example/abc-lo/index.m3u8');
    listeners.get('playingChange')!({ isPlaying: true });
    at(25_000);
    appListener('background');
    expect(track).toHaveBeenCalledWith('live_watch', {
      watch_ms: 25_000, stall_ms: 0, stalls: 0, transport: 'hls', platform: 'android', light: true,
    });
    at(26_000);
    stop();
    expect(track).toHaveBeenCalledTimes(1);
  });
});
