import { act, renderHook } from '@testing-library/react-native';
import { useAskAhead } from '../../hooks/useAskAhead';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('asks once a row near the end is drawn, and again only near the new end', () => {
  const ask = jest.fn();
  const { result, rerender } = renderHook(({ rows }: { rows: number }) => useAskAhead(rows, ask), { initialProps: { rows: 20 } });
  const draw = (from: number, to: number) => act(() => {
    for (let row = from; row <= to; row += 1) result.current(row);
    jest.runAllTimers();
  });
  draw(0, 11);
  expect(ask).not.toHaveBeenCalled();
  draw(12, 15);
  expect(ask).toHaveBeenCalledTimes(1);
  rerender({ rows: 40 });
  draw(16, 31);
  expect(ask).toHaveBeenCalledTimes(1);
  draw(32, 33);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('does not ask when the next page landed first', () => {
  const ask = jest.fn();
  const { result, rerender } = renderHook(({ rows }: { rows: number }) => useAskAhead(rows, ask), { initialProps: { rows: 20 } });
  act(() => result.current(15));
  rerender({ rows: 40 });
  act(() => { jest.runAllTimers(); });
  expect(ask).not.toHaveBeenCalled();
});
