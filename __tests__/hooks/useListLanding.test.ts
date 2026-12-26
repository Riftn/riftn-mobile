import { act, renderHook } from '@testing-library/react-native';
import { useListLanding } from '../../hooks/useListLanding';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const pass = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

it('shows the list once it stands still', async () => {
  const { result } = await renderHook(() => useListLanding(true));
  await pass(100);
  await act(() => result.current.moved());
  await pass(100);
  expect(result.current.landed).toBe(false);
  await pass(30);
  expect(result.current.landed).toBe(true);
});

it('waits for the rows, and pushes on until it has arrived', async () => {
  let there = false;
  const arrived = jest.fn(() => there);
  const { result, rerender } = await renderHook(({ ready }: { ready: boolean }) => useListLanding(ready, arrived), { initialProps: { ready: false } });
  await pass(500);
  expect(result.current.landed).toBe(false);
  await rerender({ ready: true });
  await pass(130);
  expect(arrived).toHaveBeenCalledTimes(1);
  expect(result.current.landed).toBe(false);
  there = true;
  await pass(130);
  expect(result.current.landed).toBe(true);
});

it('never stays hidden, and a touch shows it at once', async () => {
  const stuck = await renderHook(() => useListLanding(true, () => false));
  await pass(1600);
  expect(stuck.result.current.landed).toBe(true);
  const touched = await renderHook(() => useListLanding(true, () => false));
  await act(() => touched.result.current.land());
  expect(touched.result.current.landed).toBe(true);
});
