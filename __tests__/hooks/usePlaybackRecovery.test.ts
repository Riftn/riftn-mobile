import { act, renderHook } from '@testing-library/react-native';
import type { VideoPlayer } from 'expo-video';
import { usePlaybackRecovery } from '../../hooks/usePlaybackRecovery';
jest.mock('../../libs/errorReporter', () => ({ reportError: jest.fn() }));

describe('native playback recovery', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
  const setup = () => {
    const events = new Map<string, (event: any) => void>();
    const player = {
      currentTime: 0, duration: 60, status: 'readyToPlay', playing: false,
      play: jest.fn(), pause: jest.fn(), replaceAsync: jest.fn().mockResolvedValue(undefined),
      addListener: jest.fn((name: string, listener: (event: any) => void) => { events.set(name, listener); return { remove: () => events.delete(name) }; }),
    };
    return { player, events };
  };
  it('reloads source errors and clears failure after a manual retry produces progress', async () => {
    const { player, events } = setup();
    const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'clip', { component: 'Test', allowed: () => true }));
    await act(async () => result.current.recovery.start());
    await act(async () => events.get('statusChange')?.({ status: 'error' }));
    expect(player.replaceAsync).toHaveBeenCalledWith('clip');
    await act(async () => events.get('statusChange')?.({ status: 'error' }));
    expect(result.current.phase).toBe('failed');
    await act(async () => result.current.recovery.start());
    player.playing = true;
    act(() => events.get('timeUpdate')?.({ currentTime: 0.25 }));
    expect(result.current.phase).toBe('playing');
  });
  it('carries on where it was when Android reloads a clip whose length is not known yet', async () => {
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Platform.OS = 'android';
    try {
      const { player } = setup();
      const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'clip', { component: 'Test', allowed: () => true }));
      await act(async () => result.current.recovery.start());
      player.currentTime = 8.8;
      player.replaceAsync.mockImplementationOnce(async () => { player.currentTime = 0; player.duration = 0; });
      await act(async () => result.current.recovery.fail('timeout'));
      expect(player.currentTime).toBe(8.8);
    } finally {
      Platform.OS = os;
    }
  });
  it('cannot restart from a late replacement after the user pauses', async () => {
    const { player } = setup();
    let finish!: () => void;
    player.replaceAsync.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'clip', { component: 'Test', allowed: () => true }));
    act(() => { result.current.recovery.start(); result.current.recovery.fail(); result.current.recovery.stop(); });
    await act(async () => finish());
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('idle');
  });
  it('lets an iPhone player wait through stalls once it has started', () => {
    const { Platform } = require('react-native');
    const os = Platform.OS;
    Platform.OS = 'ios';
    try {
      const { player, events } = setup();
      (player as any).bufferOptions = { preferredForwardBufferDuration: 10, waitsToMinimizeStalling: false };
      renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'clip', { component: 'Test', allowed: () => true }));
      expect((player as any).bufferOptions.waitsToMinimizeStalling).toBe(false);
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      expect((player as any).bufferOptions).toEqual({ preferredForwardBufferDuration: 10, waitsToMinimizeStalling: true });
    } finally {
      Platform.OS = os;
    }
  });
  describe('late stall hand-over on iPhone', () => {
    const { Platform } = require('react-native');
    let os: string;
    beforeEach(() => { os = Platform.OS; Platform.OS = 'ios'; });
    afterEach(() => { Platform.OS = os; });
    const start = (recoverWhileVisible?: () => boolean) => {
      const { player, events } = setup();
      Object.assign(player, { bufferOptions: { preferredForwardBufferDuration: 10, waitsToMinimizeStalling: false }, bufferedPosition: 0.8 });
      const hook = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'clip', { component: 'Test', allowed: () => true, lateStallHandover: true, recoverWhileVisible }));
      return { player: player as typeof player & { bufferOptions: { waitsToMinimizeStalling: boolean }; bufferedPosition: number }, events, hook };
    };
    it('leaves a clip that has only just started alone, then hands over once a few seconds are banked', () => {
      const { player, events } = start();
      player.playing = true;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      act(() => { jest.advanceTimersByTime(1200); });
      expect(player.bufferOptions.waitsToMinimizeStalling).toBe(false);
      player.currentTime = 1.2;
      player.bufferedPosition = 4.5;
      act(() => { jest.advanceTimersByTime(400); });
      expect(player.bufferOptions.waitsToMinimizeStalling).toBe(true);
    });
    it('hands over at once when the whole clip is already banked', () => {
      const { player, events } = start();
      player.duration = 2;
      player.bufferedPosition = 2;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      expect(player.bufferOptions.waitsToMinimizeStalling).toBe(true);
    });
    it('carries on a clip that runs dry before the hand-over, and still respects a real pause', () => {
      const { player, events, hook } = start();
      act(() => { hook.result.current.recovery.start(); });
      player.play.mockClear();
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      player.currentTime = 0.7;
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(player.bufferOptions.waitsToMinimizeStalling).toBe(true);
      expect(player.play).toHaveBeenCalledTimes(1);
      expect(hook.result.current.recovery.wanted).toBe(true);
      // A pause the screen asked for stops the recovery first; nothing restarts it.
      act(() => { hook.result.current.recovery.stop(); });
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(player.play).toHaveBeenCalledTimes(1);
    });
    it('asks again when the play it asked for left the player paused', () => {
      const { player, hook } = start();
      act(() => { hook.result.current.recovery.start(); });
      expect(player.play).toHaveBeenCalledTimes(1);
      // Still paused a moment later: the request was lost, not refused.
      act(() => { jest.advanceTimersByTime(500); });
      expect(player.play).toHaveBeenCalledTimes(2);
      expect(player.pause).not.toHaveBeenCalled();
      // Running now: left alone.
      player.playing = true;
      player.currentTime = 0.2;
      act(() => { jest.advanceTimersByTime(250); });
      player.currentTime = 0.45;
      act(() => { jest.advanceTimersByTime(2000); });
      expect(player.play).toHaveBeenCalledTimes(2);
      expect(hook.result.current.phase).toBe('playing');
    });
    it('pauses and plays a player that calls itself playing but sits still on banked video', () => {
      const { player, events, hook } = start();
      player.bufferedPosition = 6;
      act(() => { hook.result.current.recovery.start(); });
      player.playing = true;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      act(() => { jest.advanceTimersByTime(1000); });
      expect(player.pause).toHaveBeenCalledTimes(1);
      expect(player.play).toHaveBeenCalledTimes(2);
      // Its own pause is not taken for the clip stopping.
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(hook.result.current.recovery.wanted).toBe(true);
      expect(player.play).toHaveBeenCalledTimes(2);
    });
    it('does not disturb a start that is still waiting for its first data', () => {
      const { player, events, hook } = start();
      player.bufferedPosition = 0;
      act(() => { hook.result.current.recovery.start(); });
      player.playing = true;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      act(() => { jest.advanceTimersByTime(3000); });
      expect(player.pause).not.toHaveBeenCalled();
      expect(player.play).toHaveBeenCalledTimes(1);
    });
    it('starts again when a pause nobody asked for lands on a short that has only just been asked to play', () => {
      const { player, events, hook } = start();
      player.bufferedPosition = 6;
      act(() => { hook.result.current.recovery.start(); });
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(hook.result.current.recovery.wanted).toBe(true);
      expect(player.play).toHaveBeenCalledTimes(2);
    });
    it('lets a pause from outside stand once the short has been running', () => {
      const { player, events, hook } = start();
      player.bufferedPosition = 20;
      act(() => { hook.result.current.recovery.start(); });
      player.playing = true;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      player.currentTime = 0.2;
      act(() => { jest.advanceTimersByTime(250); });
      player.currentTime = 0.45;
      act(() => { jest.advanceTimersByTime(250); });
      player.currentTime = 5;
      act(() => { jest.advanceTimersByTime(4500); });
      const plays = player.play.mock.calls.length;
      player.playing = false;
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(hook.result.current.recovery.wanted).toBe(false);
      expect(player.play).toHaveBeenCalledTimes(plays);
    });
    it('carries on a clip that ran dry after the player had already said it was loading', () => {
      const { player, events, hook } = start();
      act(() => { hook.result.current.recovery.start(); });
      player.playing = true;
      act(() => events.get('playingChange')?.({ isPlaying: true }));
      player.currentTime = 0.2;
      act(() => { jest.advanceTimersByTime(250); });
      player.currentTime = 0.45;
      act(() => { jest.advanceTimersByTime(250); });
      Object.assign(player, { currentTime: 4, bufferedPosition: 4.1, status: 'loading', playing: false });
      act(() => { jest.advanceTimersByTime(4000); });
      const plays = player.play.mock.calls.length;
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(player.bufferOptions.waitsToMinimizeStalling).toBe(true);
      expect(player.play).toHaveBeenCalledTimes(plays + 1);
      expect(hook.result.current.recovery.wanted).toBe(true);
    });
    it('nudges a buffered Short that lost its rate, then reloads only if still stuck', async () => {
      const { player, events, hook } = start(() => true);
      player.bufferedPosition = 20;
      await act(async () => hook.result.current.recovery.start());
      player.playing = true;
      act(() => {
        events.get('playingChange')?.({ isPlaying: true });
        jest.advanceTimersByTime(250);
        player.currentTime = 0.5;
        jest.advanceTimersByTime(250);
        player.currentTime = 4;
        jest.advanceTimersByTime(3500);
        player.playing = false;
        events.get('playingChange')?.({ isPlaying: false });
      });
      expect(hook.result.current.recovery.wanted).toBe(true);
      player.play.mockClear();
      act(() => hook.result.current.recoverFrozenClock(false));
      expect(player.play).toHaveBeenCalledTimes(1);
      expect(player.replaceAsync).not.toHaveBeenCalled();
      await act(async () => hook.result.current.recoverFrozenClock(true));
      expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    });

    it('recovers a silent clock stall and leaves a user pause or lost focus alone', () => {
      let visible = true;
      const { player, hook } = start(() => visible);
      player.bufferedPosition = 9;
      act(() => hook.result.current.recovery.start());
      player.playing = true;
      act(() => hook.result.current.recovery.progress());
      player.play.mockClear();
      act(() => hook.result.current.recoverFrozenClock(false));
      expect(player.pause).toHaveBeenCalledTimes(1);
      expect(player.play).toHaveBeenCalledTimes(1);
      visible = false;
      act(() => hook.result.current.recoverFrozenClock(true));
      visible = true;
      act(() => {
        hook.result.current.recovery.stop();
        hook.result.current.recoverFrozenClock(false);
        hook.result.current.recoverFrozenClock(true);
      });
      expect(player.play).toHaveBeenCalledTimes(1);
      expect(player.replaceAsync).not.toHaveBeenCalled();
    });

    it('keeps the startup timeout until the clock moves', async () => {
      const { player, hook } = start(() => true);
      player.playing = true;
      player.bufferedPosition = 6;
      await act(async () => hook.result.current.recovery.start());
      await act(async () => { jest.advanceTimersByTime(10001); });
      expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    });

    it('takes the end of a clip for the end, not a start gone wrong', () => {
      const { player, events, hook } = start();
      Object.assign(player, { duration: 1.5, bufferedPosition: 1.5 });
      act(() => { hook.result.current.recovery.start(); });
      player.currentTime = 1.5;
      const plays = player.play.mock.calls.length;
      act(() => events.get('playingChange')?.({ isPlaying: false }));
      expect(hook.result.current.recovery.wanted).toBe(false);
      expect(player.play).toHaveBeenCalledTimes(plays);
    });
  });
  it('recovers a silent live freeze without interrupting moving video or an intentional pause', async () => {
    const { player, events } = setup();
    const { result, unmount } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    player.playing = true;
    act(() => events.get('timeUpdate')?.({ currentTime: 1 }));
    for (let i = 1; i <= 6; i++) {
      player.currentTime = i;
      act(() => jest.advanceTimersByTime(2000));
    }
    expect(player.replaceAsync).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(6000); });
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    act(() => result.current.recovery.stop());
    act(() => events.get('playToEnd')?.({}));
    act(() => jest.advanceTimersByTime(20_000));
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('reports and reloads a live picture that stops while audio ticks continue', async () => {
    const { player, events } = setup();
    const sampleShortFrameAsync = jest.fn().mockResolvedValue(false);
    Object.assign(player, { sampleShortFrameAsync });
    const heard = jest.fn();
    const off = require('../../libs/liveStallSignal').onLiveStall('live', heard);
    const { result, unmount } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', {
      component: 'Test', allowed: () => true, live: true,
    }));
    await act(async () => result.current.recovery.start());
    player.playing = true;
    const tick = async (fresh: boolean) => {
      sampleShortFrameAsync.mockResolvedValue(fresh);
      act(() => events.get('timeUpdate')?.({ currentTime: ++player.currentTime }));
      await act(async () => { jest.advanceTimersByTime(1000); });
    };
    for (let i = 0; i < 7; i++) await tick(false); // No video established yet.
    await tick(true);
    for (let i = 0; i < 5; i++) await tick(false);
    expect(player.replaceAsync).not.toHaveBeenCalled();
    await tick(false);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    off();
    unmount();
    expect(sampleShortFrameAsync).toHaveBeenLastCalledWith(false);
  });

  it('counts a silent live freeze as a stall for the light copy', async () => {
    const { onLiveStall } = require('../../libs/liveStallSignal');
    const heard = jest.fn();
    const off = onLiveStall('live', heard);
    const { player, events } = setup();
    const { result, unmount } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    player.playing = true;
    player.currentTime = 1;
    act(() => events.get('timeUpdate')?.({ currentTime: 1 }));
    expect(heard).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(8000); });
    expect(heard).toHaveBeenCalledTimes(1);
    off();
    unmount();
  });

  it('keeps a live retryable past ten missing playlists and records recovery without its URL', async () => {
    const { player, events } = setup();
    const report = jest.requireMock('../../libs/errorReporter').reportError;
    report.mockClear();
    const { result, unmount } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'https://example.org/private/index.m3u8', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    for (let i = 0; i < 12; i++) {
      await act(async () => {
        events.get('playToEnd')?.({});
        jest.advanceTimersByTime(3000);
      });
    }
    expect(player.replaceAsync).toHaveBeenCalledTimes(12);
    expect(result.current.phase).toBe('retrying');
    player.playing = true;
    act(() => events.get('timeUpdate')?.({ currentTime: 1 }));
    expect(result.current.phase).toBe('playing');
    expect(report).toHaveBeenCalledTimes(11);
    expect(report).toHaveBeenLastCalledWith('Test', ['playback recovered'], expect.objectContaining({
      metadata: expect.objectContaining({ live: true, retries: 12, hadProgress: false, interruptionMs: 36000 }),
    }));
    expect(JSON.stringify(report.mock.calls)).not.toContain('example.org');
    unmount();
  });

  it('picks a live back up when AVPlayer drops it on an empty buffer, and lets a real pause stand', async () => {
    const { player, events } = setup();
    Object.assign(player, { duration: 0, currentTime: 40, bufferedPosition: 40.4 });
    const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    player.playing = true;
    act(() => events.get('playingChange')?.({ isPlaying: true }));
    act(() => events.get('timeUpdate')?.({ currentTime: 40.25 }));
    expect(result.current.phase).toBe('playing');
    const plays = player.play.mock.calls.length;
    player.playing = false;
    act(() => events.get('playingChange')?.({ isPlaying: false }));
    expect(player.play).toHaveBeenCalledTimes(plays + 1);
    expect(result.current.phase).toBe('loading');
    expect(result.current.recovery.wanted).toBe(true);
    // Still stuck ten seconds on: reloaded, not left frozen.
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(player.replaceAsync).toHaveBeenCalledWith('live');
    // The viewer's own pause stands.
    player.playing = true;
    act(() => events.get('playingChange')?.({ isPlaying: true }));
    act(() => events.get('timeUpdate')?.({ currentTime: 41 }));
    Object.assign(player, { currentTime: 41, bufferedPosition: 44 });
    const asked = player.play.mock.calls.length;
    act(() => { result.current.recovery.stop(); player.playing = false; events.get('playingChange')?.({ isPlaying: false }); });
    act(() => { jest.advanceTimersByTime(1000); });
    expect(result.current.recovery.wanted).toBe(false);
    expect(player.play).toHaveBeenCalledTimes(asked);
  });

  it('carries a live on when its sound output goes away, and gives in if something keeps pausing it', async () => {
    const { player, events } = setup();
    Object.assign(player, { duration: 0, currentTime: 40, bufferedPosition: 44 });
    const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    const cut = () => {
      act(() => { player.playing = true; events.get('playingChange')?.({ isPlaying: true }); });
      act(() => { player.playing = false; events.get('playingChange')?.({ isPlaying: false }); });
    };
    for (let n = 1; n <= 3; n++) {
      const plays = player.play.mock.calls.length;
      cut();
      act(() => { jest.advanceTimersByTime(300); });
      expect(player.play).toHaveBeenCalledTimes(plays + 1);
      expect(result.current.recovery.wanted).toBe(true);
    }
    cut();
    expect(result.current.recovery.wanted).toBe(false);
  });

  it('starts a live again on return when the phone paused it off screen', async () => {
    const { AppState } = require('react-native');
    const was = AppState.currentState;
    const heard: ((state: string) => void)[] = [];
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (state: string) => void) => {
      heard.push(fn);
      return { remove: jest.fn() };
    }) as never);
    const { player, events } = setup();
    Object.assign(player, { duration: 0, currentTime: 40, bufferedPosition: 44 });
    const { result } = renderHook(() => usePlaybackRecovery(player as unknown as VideoPlayer, 'live', { component: 'Test', allowed: () => true, live: true }));
    await act(async () => result.current.recovery.start());
    act(() => { player.playing = true; events.get('playingChange')?.({ isPlaying: true }); });
    AppState.currentState = 'background';
    act(() => { player.playing = false; events.get('playingChange')?.({ isPlaying: false }); });
    expect(result.current.recovery.wanted).toBe(false);
    AppState.currentState = 'active';
    await act(async () => heard.forEach((fn) => fn('active')));
    expect(result.current.recovery.wanted).toBe(true);
    AppState.currentState = was;
    spy.mockRestore();
  });
});
