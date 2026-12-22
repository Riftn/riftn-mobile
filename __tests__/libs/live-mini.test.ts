import type { VideoPlayer } from 'expo-video';
import { closeLiveMini, closeOtherLiveMini, getLiveMini, handBackLiveMiniPlayer, keepLiveMiniSound, liveMiniOwnsPlayer, openLiveMini, setLiveMiniMode, setLiveMiniMuted, setLiveMiniPlayer, setLiveMiniSeat, takeLiveMiniSeat, trackSteadyPlayback } from '../../libs/live-mini';

const base = { url: 'https://x/a.m3u8', title: 'Live', host: '@a', params: {}, mode: 'video' as const, countsAsViewer: true };

describe('live mini', () => {
  afterEach(() => closeLiveMini());

  it('keeps the handed-over seat and gives it up when closed', () => {
    const seat = jest.fn();
    openLiveMini({ ...base, streamId: 's1', release: seat });
    expect(getLiveMini()?.release).toBe(seat);
    closeLiveMini();
    expect(seat).toHaveBeenCalledTimes(1);
    expect(getLiveMini()).toBeNull();
  });

  it('hands the seat back to a viewer of the same live without leaving', () => {
    const seat = jest.fn();
    openLiveMini({ ...base, streamId: 's1', release: seat });
    expect(takeLiveMiniSeat('s2')).toBeNull();
    expect(takeLiveMiniSeat('s1')).toBe(seat);
    closeLiveMini();
    expect(seat).not.toHaveBeenCalled();
  });

  it('closes a different live, but not the same one', () => {
    const seat = jest.fn();
    openLiveMini({ ...base, streamId: 's1', release: seat });
    closeOtherLiveMini('s1');
    expect(getLiveMini()?.streamId).toBe('s1');
    closeOtherLiveMini('s2');
    expect(getLiveMini()).toBeNull();
    expect(seat).toHaveBeenCalledTimes(1);
  });

  it('swaps in a fresh seat after a reconnect', () => {
    const first = jest.fn();
    const second = jest.fn();
    openLiveMini({ ...base, streamId: 's1', release: first });
    setLiveMiniSeat('s1', second);
    expect(first).toHaveBeenCalledTimes(1);
    closeLiveMini();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('switches between the window and the listen bar', () => {
    openLiveMini({ ...base, streamId: 's1' });
    setLiveMiniMode('listen');
    expect(getLiveMini()?.mode).toBe('listen');
    setLiveMiniMode('video', true);
    expect(getLiveMini()?.float).toBe(true);
  });

  it('claims the sound again after the WebRTC picture closes, unless it was muted', () => {
    jest.useFakeTimers();
    const set = jest.fn();
    const player = { playing: true, get muted() { return false; }, set muted(value: boolean) { set(value); }, pause: jest.fn() } as unknown as VideoPlayer;
    openLiveMini({ ...base, streamId: 's1' });
    const stop = keepLiveMiniSound(player, base.url);
    jest.advanceTimersByTime(300);
    expect(set).toHaveBeenCalledWith(false);
    set.mockClear();
    setLiveMiniMuted(true);
    expect(getLiveMini()?.muted).toBe(true);
    jest.advanceTimersByTime(1000);
    expect(set).not.toHaveBeenCalled();
    stop();
    jest.useRealTimers();
  });

  it('trusts its own player only after it keeps moving, and drops it when it stands still', () => {
    const look = trackSteadyPlayback();
    // One frame and then loading for good, as on a slow broadcast.
    expect([look(0, false), look(1, true), look(1, false), look(1, false), look(1, false), look(1, false)].at(-1))
      .toEqual({ steady: false, stuck: true });
    expect([2, 3, 4].map((time) => look(time, true).steady)).toEqual([false, false, false]);
    expect(look(5, true)).toEqual({ steady: true, stuck: false });
    // A short hiccup changes nothing, a long one does.
    expect(look(5, true).steady).toBe(true);
    expect(look(6, true).steady).toBe(true);
    expect([6, 6, 6].map((time) => look(time, true).steady)).toEqual([true, true, true]);
    expect(look(6, false)).toEqual({ steady: false, stuck: true });
  });

  it('keeps a paused, silent handoff quiet across mode changes', () => {
    openLiveMini({ ...base, streamId: 's1', paused: true, muted: true });
    setLiveMiniMode('listen');
    setLiveMiniMode('video');
    expect(getLiveMini()).toMatchObject({ paused: true, muted: true });
  });

  it('hands the decoder back to the same live without pausing or muting it', () => {
    const player = { pause: jest.fn(), muted: false };
    openLiveMini({ ...base, streamId: 's1' });
    expect(liveMiniOwnsPlayer(base.url)).toBe(true);
    setLiveMiniPlayer(base.url, player as unknown as VideoPlayer);
    handBackLiveMiniPlayer('s1', base.url);
    expect(liveMiniOwnsPlayer(base.url)).toBe(false);
    expect(player.pause).not.toHaveBeenCalled();
    expect(player.muted).toBe(false);
  });

  it('stops the decoder when the viewer dismisses the mini', () => {
    const player = { pause: jest.fn(), muted: false };
    openLiveMini({ ...base, streamId: 's1' });
    setLiveMiniPlayer(base.url, player as unknown as VideoPlayer);
    closeLiveMini();
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(player.muted).toBe(true);
  });
});
