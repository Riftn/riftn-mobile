import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useLiveControl } from '../../components/VideoPlayerCore/useLiveControl';
import type { LiveControl, LiveStart } from '../../libs/liveTimeshift';

/** An expo-video player for a live: `open()` makes it ready, `offset` behind the clock. */
function livePlayer() {
  const listeners: Record<string, ((event: any) => void)[]> = {};
  const player = {
    status: 'loading',
    playing: true,
    currentOffsetFromLive: null as number | null,
    targetOffsetFromLive: 0,
    seekTolerance: {} as object,
    seekBy: jest.fn(),
    addListener: (name: string, listener: (event: any) => void) => {
      (listeners[name] ??= []).push(listener);
      return { remove: () => { listeners[name] = listeners[name].filter(l => l !== listener); } };
    },
  };
  const emit = (name: string, event = {}) => listeners[name]?.forEach(l => l(event));
  return {
    player,
    emit,
    listening: () => Object.values(listeners).flat().length,
    open: (offset: number | null) => {
      player.status = 'readyToPlay';
      player.currentOffsetFromLive = offset;
      emit('statusChange', { status: 'readyToPlay' });
    },
  };
}

function mount(start: LiveStart | null = null, ready?: number) {
  const live = livePlayer();
  if (ready != null) live.open(ready);
  const ref: { current: LiveControl | null } = { current: null };
  const pause = jest.fn(), play = jest.fn(), reload = jest.fn();
  const view = renderHook<void, { pictured: boolean }>(
    ({ pictured }) => useLiveControl({ ref, player: live.player as any, start, pictured, pause, play, reload }),
    { initialProps: { pictured: true } },
  );
  return { ...live, ref, view, pause, play, reload };
}

describe('the live player and its timeline', () => {
  const os = Platform.OS;
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); Platform.OS = os; });

  it('goes to the newest spot once open, not to the ones pressed on the way', () => {
    Platform.OS = 'android';
    const { ref, player, open } = mount();
    ref.current!.goTo(10, null, -10);
    ref.current!.goTo(20, null, -10);
    ref.current!.goTo(30, null, -10);
    expect(player.seekBy).not.toHaveBeenCalled();
    expect(ref.current!.settled()).toBe(false);
    open(4);
    expect(player.seekBy.mock.calls).toEqual([[-30]]);
    expect(ref.current!.base()).toBe(4);
    expect(ref.current!.settled()).toBe(true);
  });

  it('measures each later move from where the player is, so moves never add up', () => {
    Platform.OS = 'android';
    const { ref, player } = mount(null, 4);
    ref.current!.goTo(60, 4, -999);
    expect(player.seekBy).toHaveBeenLastCalledWith(-60);
    expect(player.seekTolerance).toEqual({ toleranceBefore: 2.5, toleranceAfter: 0 });
    // Still at the old place while that loads: asking again asks for the same.
    ref.current!.goTo(60, 4, -999);
    expect(player.seekBy).toHaveBeenLastCalledWith(-60);
    player.currentOffsetFromLive = 64;
    ref.current!.goTo(0, 4, -999);
    expect(player.seekBy).toHaveBeenLastCalledWith(60);
    expect(player.seekTolerance).toEqual({ toleranceBefore: 0, toleranceAfter: 0 });
  });

  it('loads the live again only when it had stopped', () => {
    const { ref, player, reload } = mount(null, 7);
    expect(ref.current!.reopen()).toBe(false);
    player.status = 'loading';
    expect(ref.current!.reopen()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('opens an iPhone live on the older moment itself', () => {
    Platform.OS = 'ios';
    const { ref, player, open, emit } = mount({ paused: false, behind: 60, at: Date.now() });
    expect(player.targetOffsetFromLive).toBe(63);
    // The item arrives after the player does and is told again.
    player.targetOffsetFromLive = 0;
    emit('sourceChange');
    expect(player.targetOffsetFromLive).toBe(63);
    open(63);
    expect(player.seekBy).not.toHaveBeenCalled();
    expect(ref.current!.base()).toBe(3);
  });

  it('moves an iPhone back itself when it opened at live all the same', () => {
    Platform.OS = 'ios';
    const { player, open } = mount({ paused: false, behind: 60, at: Date.now() });
    open(4);
    expect(player.seekBy.mock.calls).toEqual([[-60]]);
  });

  it('waits for the iPhone to know where it stands', () => {
    Platform.OS = 'ios';
    const { ref, player, open } = mount({ paused: false, behind: 60, at: Date.now() });
    open(null);
    expect(ref.current!.settled()).toBe(false);
    expect(ref.current!.offset()).toBeNull();
    player.currentOffsetFromLive = 4;
    jest.advanceTimersByTime(100);
    expect(player.seekBy).toHaveBeenCalledTimes(1);
    expect(ref.current!.settled()).toBe(true);
  });

  it('is not settled before the first picture, unless none comes', () => {
    const { ref, view } = mount(null, 4);
    view.rerender({ pictured: false });
    expect(ref.current!.settled()).toBe(false);
    jest.advanceTimersByTime(4100);
    expect(ref.current!.settled()).toBe(true);
  });

  it('lets go of the player on the way out', () => {
    const { ref, view, listening } = mount();
    expect(listening()).toBe(2);
    view.unmount();
    expect(listening()).toBe(0);
    expect(ref.current).toBeNull();
  });
});
