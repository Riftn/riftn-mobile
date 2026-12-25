import { act, renderHook } from '@testing-library/react-native';
import { useFeedScrollLifecycle } from '../../hooks/useFeedScrollLifecycle';
import { __resetScrollActivityForTests, interruptScrolling, isFeedScrolling, isAnyListScrolling } from '../../libs/scrollActivity';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null) }));

beforeEach(() => { jest.useFakeTimers(); __resetScrollActivityForTests(); });
afterEach(() => { __resetScrollActivityForTests(); jest.useRealTimers(); });

it('keeps capture and autoplay paused through the lift-to-fling handoff', () => {
  const begin = jest.fn();
  const settled = jest.fn();
  const { result } = renderHook(() => useFeedScrollLifecycle(begin, settled));
  act(() => result.current.begin());
  act(() => result.current.endDrag());
  act(() => jest.advanceTimersByTime(32));
  act(() => result.current.momentumBegin());
  act(() => jest.advanceTimersByTime(500));
  expect(isFeedScrolling()).toBe(true);
  expect(begin).toHaveBeenCalledTimes(1);
  expect(settled).not.toHaveBeenCalled();
  act(() => result.current.momentumEnd());
  expect(isFeedScrolling()).toBe(false);
  expect(settled).toHaveBeenCalledTimes(1);
});

it('settles a drag without momentum once, and cancels work on unmount', () => {
  const settled = jest.fn();
  const { result, unmount } = renderHook(() => useFeedScrollLifecycle(jest.fn(), settled));
  act(() => result.current.begin());
  act(() => result.current.endDrag());
  act(() => jest.advanceTimersByTime(119));
  expect(isFeedScrolling()).toBe(true);
  act(() => jest.advanceTimersByTime(1));
  act(() => result.current.settle());
  expect(settled).toHaveBeenCalledTimes(1);
  act(() => result.current.begin());
  act(() => result.current.endDrag());
  unmount();
  expect(isFeedScrolling()).toBe(false);
  act(() => jest.advanceTimersByTime(200));
  expect(settled).toHaveBeenCalledTimes(1);
});

it('ignores the interrupted fling end when a new finger owns the same list', () => {
  const settled = jest.fn();
  const { result } = renderHook(() => useFeedScrollLifecycle(undefined, settled));
  act(() => {
    result.current.begin();
    result.current.endDrag();
    result.current.momentumBegin();
    result.current.begin();
    result.current.momentumEnd();
    jest.advanceTimersByTime(20000);
  });
  expect(isFeedScrolling()).toBe(true);
  expect(settled).not.toHaveBeenCalled();
  act(() => interruptScrolling());
  expect(isFeedScrolling()).toBe(false);
  expect(settled).toHaveBeenCalledTimes(1);
});

it('cleans up missing momentum ends and does not capture taps for panels', () => {
  const { result } = renderHook(() => useFeedScrollLifecycle(undefined, undefined, true, true));
  act(() => { result.current.begin(); result.current.endDrag(); result.current.momentumBegin(); });
  expect(isFeedScrolling()).toBe(false);
  expect(isAnyListScrolling()).toBe(true);
  act(() => jest.advanceTimersByTime(15000));
  expect(isAnyListScrolling()).toBe(false);
});

it('only releases the unmounted list when two lists move', () => {
  const a = renderHook(() => useFeedScrollLifecycle());
  const b = renderHook(() => useFeedScrollLifecycle());
  act(() => { a.result.current.begin(); b.result.current.begin(); });
  a.unmount();
  expect(isFeedScrolling()).toBe(true);
  b.unmount();
  expect(isFeedScrolling()).toBe(false);
});
