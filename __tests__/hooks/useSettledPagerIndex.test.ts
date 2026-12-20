import { act, renderHook } from '@testing-library/react-native';
import { useSettledPagerIndex } from '../../hooks/useSettledPagerIndex';

describe('shorts landing after interrupted momentum', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps the tapped page through native startup events and then follows the first swipe', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 10));
    act(() => {
      result.current.observe(2400);
      result.current.settleNative(1600);
      result.current.candidate(2);
      jest.advanceTimersByTime(200);
    });
    expect(commit).not.toHaveBeenCalled();

    act(() => {
      result.current.begin();
      result.current.endDrag(3100);
      result.current.momentum();
      result.current.settleNative(3200);
    });
    expect(commit.mock.calls).toEqual([[4]]);
  });

  it('ignores passing candidates until momentum lands on the final page', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 10));
    act(() => result.current.candidate(0));
    commit.mockClear();
    act(() => {
      result.current.begin();
      result.current.candidate(1);
      result.current.endDrag(900);
      result.current.begin();
      result.current.candidate(2);
      jest.advanceTimersByTime(1000);
    });
    expect(commit).not.toHaveBeenCalled();
    act(() => result.current.settle(2400));
    expect(commit.mock.calls).toEqual([[3]]);
  });

  it('handles a release without momentum and cancels it on another drag', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 10));
    act(() => { result.current.begin(); result.current.endDrag(800); });
    act(() => jest.advanceTimersByTime(160));
    expect(commit).toHaveBeenLastCalledWith(1);
    commit.mockClear();
    act(() => { result.current.begin(); result.current.endDrag(1600); result.current.begin(); });
    act(() => jest.advanceTimersByTime(1000));
    expect(commit).not.toHaveBeenCalled();
  });

  it('uses current dimensions and item count, clamps the footer, and cleans up', () => {
    const commit = jest.fn();
    const { result, rerender, unmount } = renderHook(
      ({ height, count }: { height: number; count: number }) => useSettledPagerIndex(commit, height, count),
      { initialProps: { height: 800, count: 2 } },
    );
    rerender({ height: 600, count: 4 });
    act(() => result.current.settle(5000));
    expect(commit).toHaveBeenLastCalledWith(3);
    act(() => result.current.settle(-300));
    expect(commit).toHaveBeenLastCalledWith(0);
    act(() => { result.current.begin(); result.current.endDrag(600); });
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('commits the landing offset when Android omits momentum-end', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 5));
    act(() => { result.current.begin(); result.current.endDrag(300); result.current.momentum(); });
    act(() => { result.current.observe(600); jest.advanceTimersByTime(100); result.current.observe(800); });
    expect(commit).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(160));
    expect(commit).toHaveBeenCalledWith(1);
  });

  it('keeps passing pages inactive and cancels the fallback on a native landing', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 5));
    act(() => { result.current.begin(); result.current.observe(800); result.current.candidate(1); });
    expect(commit).not.toHaveBeenCalled();
    act(() => { result.current.settle(1600); jest.advanceTimersByTime(200); });
    expect(commit.mock.calls).toEqual([[2]]);
  });

  it('ignores a delayed viewability callback from the page just left', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 932, 10));
    act(() => {
      result.current.begin();
      result.current.endDrag(1300);
      result.current.momentum();
      result.current.settleNative(1864);
      result.current.candidate(1);
    });
    expect(commit.mock.calls).toEqual([[2]]);
  });

  it('never starts a passing player while the finger holds the pager', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 5));
    act(() => { result.current.begin(); result.current.observe(600); jest.advanceTimersByTime(1000); });
    expect(commit).not.toHaveBeenCalled();
    act(() => { result.current.endDrag(800); jest.advanceTimersByTime(160); });
    expect(commit).toHaveBeenCalledWith(1);
  });

  it('starts the next short as the snap comes to rest, before momentum-end', () => {
    const commit = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 5));
    act(() => { result.current.begin(); result.current.endDrag(300); result.current.momentum(); });
    // Racing past a page boundary is never a landing.
    act(() => { result.current.observe(760); jest.advanceTimersByTime(32); result.current.observe(840); });
    expect(commit).not.toHaveBeenCalled();
    // Easing into the page: close and slow.
    act(() => { jest.advanceTimersByTime(32); result.current.observe(1590); jest.advanceTimersByTime(32); result.current.observe(1595); });
    expect(commit).toHaveBeenCalledWith(2);
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('Shorts playback during a swipe', () => {
  const { Platform } = require('react-native');
  const originalOS = Platform.OS;
  beforeEach(() => { jest.useFakeTimers(); Platform.OS = 'android'; });
  afterEach(() => { Platform.OS = originalOS; jest.useRealTimers(); });

  it.each(['ios', 'android'])('keeps the selected short across a resize on %s', os => {
    Platform.OS = os;
    const commit = jest.fn();
    const { result, rerender } = renderHook(
      ({ height }: { height: number }) => useSettledPagerIndex(commit, height, 10),
      { initialProps: { height: 800 } },
    );
    act(() => {
      result.current.settle(2400);
      result.current.begin();
      result.current.endDrag(2450);
    });
    // The old third-page offset now lines up with page four.
    rerender({ height: 600 });
    act(() => {
      jest.advanceTimersByTime(200);
      result.current.observe(2400);
      result.current.candidate(4);
      result.current.settleNative(2400);
    });
    expect(commit.mock.calls).toEqual([[3]]);
    expect(result.current.hasPaged.current).toBe(false);

    act(() => {
      result.current.begin();
      result.current.endDrag(2400);
      result.current.settleNative(2400);
    });
    expect(commit.mock.calls).toEqual([[3], [4]]);
  });

  it('starts each Android short once, with no silent playback before landing in either direction', () => {
    const commit = jest.fn();
    const preview = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 10, preview));
    let from = 0;
    for (const index of [1, 2, 3, 2, 1]) {
      const direction = Math.sign(index - from);
      const target = index * 800;
      act(() => {
        result.current.begin();
        result.current.observe(from * 800 + direction * 12);
        result.current.observe(target - direction * 300);
        result.current.endDrag(target - direction * 300);
        result.current.momentum();
        result.current.observe(target - direction * 30);
        jest.advanceTimersByTime(32);
        result.current.observe(target - direction * 4);
      });
      expect(commit).toHaveBeenLastCalledWith(index);
      act(() => {
        result.current.settleNative(target);
        result.current.candidate(index);
        jest.advanceTimersByTime(500);
      });
      from = index;
    }
    expect(preview).not.toHaveBeenCalled();
    expect(commit.mock.calls).toEqual([[1], [2], [3], [2], [1]]);
  });

  it('ignores stale Android momentum under a new drag, even with a long hold and no final end event', () => {
    const commit = jest.fn();
    const preview = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(commit, 800, 10, preview));
    act(() => {
      result.current.begin();
      result.current.endDrag(500);
      result.current.momentum();
      result.current.begin();
      result.current.observe(1000);
      result.current.momentum();
      result.current.settleNative(800);
      result.current.observe(1510);
      jest.advanceTimersByTime(700);
    });
    expect(commit).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    act(() => { result.current.endDrag(1600); jest.advanceTimersByTime(160); });
    expect(commit.mock.calls).toEqual([[2]]);
  });

  it('keeps the silent drag preview on iOS', () => {
    Platform.OS = 'ios';
    const preview = jest.fn();
    const { result } = renderHook(() => useSettledPagerIndex(jest.fn(), 800, 10, preview));
    act(() => { result.current.begin(); result.current.observe(300); });
    expect(preview).toHaveBeenCalledWith(300);
  });
});
