import {
  behindForRatio, behindFromOffset, createLiveTimeshift, formatBehind, isBehindLive, openedAt, snapFor,
  subscribeTimeshift, TIMESHIFT_WINDOW_SEC, windowForAge, type LiveControl,
} from '../../libs/liveTimeshift';

describe('live timeshift', () => {
  it('places the viewer on the last three minutes', () => {
    expect(snapFor(0, false).ratio).toBe(1);
    expect(snapFor(90, true)).toEqual({ behind: 90, ratio: 0.5, windowSec: 180, paused: true });
    expect(snapFor(TIMESHIFT_WINDOW_SEC * 2, false).ratio).toBe(0);
  });

  it('maps the line back to seconds', () => {
    expect(behindForRatio(0.5)).toBe(90);
    expect(behindForRatio(2)).toBe(0);
  });

  it('only spans what a young broadcast has', () => {
    expect(windowForAge(40)).toBe(40);
    expect(windowForAge(2)).toBe(10);
    expect(windowForAge(9000)).toBe(TIMESHIFT_WINDOW_SEC);
    expect(windowForAge(null)).toBe(TIMESHIFT_WINDOW_SEC);
    expect(snapFor(20, false, 40).ratio).toBe(0.5);
    expect(behindForRatio(0.5, 40)).toBe(20);
  });

  it('knows whether an iPhone opened on the moment asked for', () => {
    // There already, give or take: nothing to move.
    expect(openedAt(63, 62)).toEqual({ base: 3, by: 0 });
    // At live instead: go back from there.
    expect(openedAt(4, 60)).toEqual({ base: 4, by: -60 });
    // On a spot asked for before the newest one, or before going back to live.
    expect(openedAt(63, 120)).toEqual({ base: 3, by: -60 });
    expect(openedAt(63, 0)).toEqual({ base: 3, by: 60 });
  });

  it('does not count normal HLS latency as behind', () => {
    expect(behindFromOffset(6, 5)).toBe(1);
    expect(behindFromOffset(48, 6)).toBe(42);
    expect(behindFromOffset(4, null)).toBe(0);
    expect(isBehindLive({ behind: 2 })).toBe(false);
    expect(isBehindLive({ behind: 4 })).toBe(true);
  });

  it('writes the gap the way the tag shows it', () => {
    expect(formatBehind(42)).toBe('−0:42');
    expect(formatBehind(125)).toBe('−2:05');
  });
});

describe('live control polling', () => {
  afterEach(() => { jest.useRealTimers(); });

  it('shares reads, skips unchanged seconds and stops with the last control', () => {
    jest.useFakeTimers();
    const snapshot = jest.fn(() => snapFor(0, false) as ReturnType<typeof snapFor> | null);
    const player = {
      snapshot, subscribe: () => () => undefined, prepare: jest.fn(), seek: jest.fn(), jump: jest.fn(),
      goLive: jest.fn(), togglePlay: jest.fn(), dispose: jest.fn(),
    };
    const tag = jest.fn(), bar = jest.fn(), mark = jest.fn();
    const off = [tag, bar, mark].map(listener => subscribeTimeshift(player, listener));
    jest.advanceTimersByTime(1000);
    expect(snapshot).toHaveBeenCalledTimes(3);
    expect(tag).toHaveBeenCalledTimes(1);

    off[0]();
    snapshot.mockReturnValue(snapFor(3, true));
    jest.advanceTimersByTime(500);
    expect(tag).toHaveBeenCalledTimes(1);
    expect(bar).toHaveBeenLastCalledWith(snapFor(3, true));
    expect(mark).toHaveBeenLastCalledWith(snapFor(3, true));
    off[1]();
    snapshot.mockReturnValue(null);
    jest.advanceTimersByTime(500);
    expect(mark).toHaveBeenLastCalledWith(null);
    off[2]();
    jest.advanceTimersByTime(1000);
    expect(snapshot).toHaveBeenCalledTimes(5);
    expect(jest.getTimerCount()).toBe(0);
  });
});

/** A live whose HLS player answers `answersIn` ms after a move, 4 s behind the clock at live. */
function room({ webRtc = false, answersIn = 600 } = {}) {
  const LIVE = 4;
  let offset = LIVE;
  let settled = true;
  let arrive: ReturnType<typeof setTimeout> | undefined;
  const state = { webRtc, mounted: !webRtc, live: true, dry: false };
  const control = {
    offset: () => offset,
    base: () => LIVE,
    settled: () => settled,
    paused: () => false,
    pause: jest.fn(),
    play: jest.fn(),
    goTo: jest.fn((behind: number) => {
      settled = false;
      clearTimeout(arrive);
      arrive = setTimeout(() => { offset = LIVE + behind; settled = true; }, answersIn);
    }),
    reopen: jest.fn(() => state.dry),
  } satisfies LiveControl;
  const player = {
    live: () => state.live,
    control: () => (state.mounted ? control : null),
    onWebRtc: () => state.webRtc,
    windowSec: () => 180,
    toHls: jest.fn((_paused: boolean, _behind: number) => { state.webRtc = false; }),
    stayOnHls: jest.fn(),
    backToWebRtc: jest.fn(),
    prepare: jest.fn(),
  };
  const timeshift = createLiveTimeshift(player);
  timeshift.snapshot();
  return { state, control, player, timeshift };
}

describe('moving through a live', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('shows the picked spot at once and as loading until its picture is up', () => {
    const { timeshift, control } = room();
    const drawn = jest.fn();
    timeshift.subscribe(drawn);
    timeshift.seek(1 - 60 / 180);
    expect(drawn).toHaveBeenCalled();
    expect(timeshift.snapshot()).toMatchObject({ behind: expect.closeTo(60, 3), loading: true });
    expect(control.goTo).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    expect(timeshift.snapshot()!.loading).toBe(true);
    expect(timeshift.snapshot()!.behind).toBeCloseTo(60.5, 3);
    jest.advanceTimersByTime(300);
    expect(timeshift.snapshot()!.loading).toBeUndefined();
    expect(timeshift.snapshot()!.behind).toBeCloseTo(60, 0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('turns quick presses into one trip to the last of them', () => {
    const { timeshift, control } = room();
    for (let press = 0; press < 5; press++) {
      expect(timeshift.jump(-10)).toBe(true);
      jest.advanceTimersByTime(50);
    }
    expect(Math.round(timeshift.snapshot()!.behind)).toBe(50);
    jest.advanceTimersByTime(1000);
    expect(control.goTo).toHaveBeenCalledTimes(2);
    expect(Math.round(control.goTo.mock.calls[1][0])).toBe(50);
    expect(timeshift.snapshot()!.loading).toBeUndefined();
  });

  it('keeps presses made while the player is still opening', () => {
    const { timeshift, control, state, player } = room({ webRtc: true });
    timeshift.jump(-10);
    expect(player.toHls).toHaveBeenCalledWith(false, 10);
    timeshift.jump(-10);
    timeshift.jump(-10);
    jest.advanceTimersByTime(600);
    expect(timeshift.snapshot()).toMatchObject({ loading: true });
    expect(player.toHls).toHaveBeenCalledTimes(1);
    state.mounted = true;
    jest.advanceTimersByTime(100);
    expect(Math.round(control.goTo.mock.calls[0][0])).toBe(31);
    jest.advanceTimersByTime(1000);
    expect(timeshift.snapshot()!.loading).toBeUndefined();
  });

  it('remembers play when it is pressed before the player is there', () => {
    const { timeshift, control, state, player } = room({ webRtc: true });
    timeshift.togglePlay();
    expect(player.toHls).toHaveBeenCalledWith(true, 0);
    timeshift.togglePlay();
    expect(control.play).not.toHaveBeenCalled();
    state.mounted = true;
    jest.advanceTimersByTime(100);
    expect(control.play).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(100);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('goes back to live on HLS first, then hands over to WebRTC', () => {
    const { timeshift, control, player } = room();
    timeshift.seek(0.5);
    jest.advanceTimersByTime(1000);
    timeshift.goLive();
    expect(timeshift.snapshot()).toMatchObject({ behind: 0, loading: true });
    expect(control.goTo).toHaveBeenLastCalledWith(0, 6, expect.closeTo(90, 0));
    expect(player.backToWebRtc).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(timeshift.snapshot()).toMatchObject({ behind: 0, ratio: 1 });
  });

  it('stays on HLS when the viewer moves again on the way back', () => {
    const { timeshift, player } = room();
    timeshift.seek(0.5);
    timeshift.goLive();
    timeshift.jump(-10);
    expect(player.stayOnHls).toHaveBeenCalledTimes(2);
    expect(timeshift.snapshot()!.behind).toBe(10);
  });

  it('opens the live again when it had stopped to load', () => {
    const { timeshift, control, state } = room();
    timeshift.seek(0.5);
    jest.advanceTimersByTime(1000);
    control.goTo.mockClear();
    state.dry = true;
    timeshift.goLive();
    expect(control.reopen).toHaveBeenCalledTimes(1);
    expect(control.goTo).not.toHaveBeenCalled();
  });

  it('calls a live that came back a few seconds behind live', () => {
    const { timeshift, control } = room();
    control.offset = () => 7.5;
    expect(timeshift.snapshot()!.behind).toBe(0);
    control.offset = () => 20;
    expect(isBehindLive(timeshift.snapshot())).toBe(true);
  });

  it('has nowhere to go past live', () => {
    const { timeshift, control } = room();
    expect(timeshift.jump(10)).toBe(false);
    expect(control.goTo).not.toHaveBeenCalled();
  });

  it('counts a pause as falling behind, and stops looking when the live ends', () => {
    const { timeshift, control, state } = room({ webRtc: true });
    timeshift.togglePlay();
    jest.advanceTimersByTime(5000);
    expect(timeshift.snapshot()).toMatchObject({ behind: 5, paused: true });
    timeshift.seek(0.5);
    state.live = false;
    jest.advanceTimersByTime(200);
    expect(timeshift.snapshot()).toBeNull();
    expect(control.goTo).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('gives up showing a spot that never loads', () => {
    const { timeshift } = room({ answersIn: 60_000 });
    timeshift.seek(0.5);
    jest.advanceTimersByTime(14_000);
    expect(timeshift.snapshot()!.loading).toBe(true);
    jest.advanceTimersByTime(1500);
    expect(timeshift.snapshot()!.loading).toBeUndefined();
  });
});
