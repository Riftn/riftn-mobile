import { act, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { LIVE_DOUBLE_TAP_MS, liveTapZone, useLiveTapGestures } from '../../hooks/useLiveTapGestures';

describe('live tap gestures', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const setup = (like?: () => void) => {
    const toggle = jest.fn<() => void>();
    const jump = jest.fn<(side: -1 | 1) => boolean | void>();
    const onOutside = jest.fn<() => void>();
    const hook = renderHook(() => useLiveTapGestures({
      toggle, jump, onOutside, liveLike: like ? { streamId: 'live', like } : undefined,
    }));
    return { toggle, jump, onOutside, tap: (x: number, y = 500) => act(() => hook.result.current.tap(x, y, 300, 1000)), hook };
  };

  it('splits the picture into a middle band and the rest', () => {
    expect(liveTapZone(500, 1000)).toBe('band');
    expect(liveTapZone(100, 1000)).toBe('outside');
    expect(liveTapZone(900, 1000)).toBe('outside');
  });

  it('one tap in the middle pauses at once', () => {
    const { toggle, tap } = setup();
    tap(150);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('likes once on a live center double tap without toggling or jumping', () => {
    const like = jest.fn();
    const { tap, toggle, jump } = setup(like);
    tap(150);
    tap(155);
    act(() => { jest.advanceTimersByTime(LIVE_DOUBLE_TAP_MS + 10); });
    expect(like).toHaveBeenCalledTimes(1);
    expect(toggle).not.toHaveBeenCalled();
    expect(jump).not.toHaveBeenCalled();
  });

  it('still pauses on a single live center tap and seeks on side doubles', () => {
    const like = jest.fn();
    const { tap, toggle, jump } = setup(like);
    tap(150);
    expect(toggle).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(LIVE_DOUBLE_TAP_MS + 10); });
    expect(toggle).toHaveBeenCalledTimes(1);
    tap(20); tap(20);
    expect(jump).toHaveBeenCalledWith(-1);
    expect(like).not.toHaveBeenCalled();
  });

  it('does not pair center taps across an outside tap or a room change', () => {
    const like = jest.fn();
    const toggle = jest.fn<() => void>();
    const jump = () => false;
    const hook = renderHook((streamId: string) => useLiveTapGestures({
      toggle, jump, liveLike: { streamId, like },
    }), { initialProps: 'first' });
    const tap = (y = 500) => act(() => hook.result.current.tap(150, y, 300, 1000));
    tap(); tap(50); tap();
    hook.rerender('next');
    tap();
    act(() => { jest.advanceTimersByTime(LIVE_DOUBLE_TAP_MS + 10); });
    expect(like).not.toHaveBeenCalled();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('one tap on a side pauses after the double tap window', () => {
    const { toggle, jump, tap } = setup();
    tap(20);
    expect(toggle).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(LIVE_DOUBLE_TAP_MS + 10); });
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(jump).not.toHaveBeenCalled();
  });

  it.each([[20, 50], [280, 900]])('cancels the pending tap at x=%i when an outside tap at y=%i takes over', (x, y) => {
    const like = jest.fn();
    const { tap, toggle, jump, onOutside } = setup(like);
    tap(x);
    tap(150, y);
    act(() => { jest.advanceTimersByTime(LIVE_DOUBLE_TAP_MS + 10); });
    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(toggle).not.toHaveBeenCalled();
    expect(jump).not.toHaveBeenCalled();
    expect(like).not.toHaveBeenCalled();
  });

  it('a double tap on a side jumps, and more taps keep jumping', () => {
    const { toggle, jump, tap, hook } = setup();
    tap(20); tap(20);
    expect(jump).toHaveBeenLastCalledWith(-1);
    tap(20);
    expect(jump).toHaveBeenCalledTimes(2);
    expect(hook.result.current.seekFlash?.total).toBe(20);
    tap(280); tap(280);
    expect(jump).toHaveBeenLastCalledWith(1);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(toggle).not.toHaveBeenCalled();
  });

  it('taps above or below the band go to the caller', () => {
    const { toggle, onOutside, tap } = setup();
    tap(150, 50);
    expect(onOutside).toHaveBeenCalledTimes(1);
    expect(toggle).not.toHaveBeenCalled();
  });
});
