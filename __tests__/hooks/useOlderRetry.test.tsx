import { act, renderHook } from '@testing-library/react-native';
import { useOlderRetry } from '../../hooks/useOlderRetry';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('asks again after a pause, and stops after five in a row', () => {
  const again = jest.fn();
  const { result, unmount } = renderHook(() => useOlderRetry(again));
  expect(result.current.waiting()).toBe(false);
  act(() => result.current.failed());
  expect(result.current.waiting()).toBe(true);
  act(() => { jest.advanceTimersByTime(3000); });
  expect(again).toHaveBeenCalledTimes(1);
  expect(result.current.waiting()).toBe(false);
  for (let i = 0; i < 4; i += 1) act(() => { result.current.failed(); jest.advanceTimersByTime(3000); });
  expect(again).toHaveBeenCalledTimes(4);
  act(() => result.current.loaded());
  act(() => result.current.failed());
  unmount();
  jest.advanceTimersByTime(9000);
  expect(again).toHaveBeenCalledTimes(4);
});
