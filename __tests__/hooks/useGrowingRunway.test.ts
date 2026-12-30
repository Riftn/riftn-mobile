import { act, renderHook } from '@testing-library/react-native';
import { useGrowingRunway } from '../../hooks/useGrowingRunway';

describe('drawing a grid ahead of the screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('grows in steps once there are tiles, then stays', () => {
    const { result, rerender } = renderHook(({ filled }: { filled: boolean }) => useGrowingRunway(1000, true, filled), { initialProps: { filled: false } });
    act(() => { jest.advanceTimersByTime(2000); });
    expect(result.current).toBe(200);
    rerender({ filled: true });
    const seen = [result.current];
    for (let i = 0; i < 4; i++) { act(() => { jest.advanceTimersByTime(180); }); seen.push(result.current); }
    expect(seen).toEqual([200, 450, 700, 1000, 1000]);
  });

  it('leaves lists of full posts alone', () => {
    const { result } = renderHook(() => useGrowingRunway(1000, false, true));
    expect(result.current).toBe(1000);
  });
});
