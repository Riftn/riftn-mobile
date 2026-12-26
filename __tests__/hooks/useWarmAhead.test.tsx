import { act, renderHook } from '@testing-library/react-native';
import { Image } from 'expo-image';
import { useWarmAhead } from '../../hooks/useWarmAhead';

jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn() } }));

const settle = async () => { for (let i = 0; i < 12; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(10); }); };

describe('useWarmAhead', () => {
  const prefetch = jest.mocked(Image.prefetch);
  beforeEach(() => { jest.useFakeTimers(); prefetch.mockReset().mockResolvedValue(true); });
  afterEach(() => jest.useRealTimers());

  const asked = () => prefetch.mock.calls.map(([urls]) => urls as string[]);
  const uriOf = (index: number) => `p${index}`;

  it('fetches the nearest pictures a few at a time, and stops a set way ahead', async () => {
    renderHook(() => useWarmAhead(500, uriOf, { ahead: 50, batch: 20 }));
    await settle();
    expect(asked().map((urls) => urls.length)).toEqual([20, 20, 10]);
    expect(asked().flat()).toEqual(Array.from({ length: 50 }, (_, i) => `p${i}`));
  });

  it('carries on from the row being drawn, and never asks for one twice', async () => {
    const { result } = renderHook(() => useWarmAhead(500, uriOf, { ahead: 50, batch: 20 }));
    await settle();
    act(() => result.current(200));
    await settle();
    act(() => result.current(210));
    await settle();
    const all = asked().flat();
    expect(all.slice(50)).toEqual(Array.from({ length: 60 }, (_, i) => `p${200 + i}`));
    expect(new Set(all).size).toBe(all.length);
  });

  it('goes on when a page lands, and past pictures that fail', async () => {
    prefetch.mockRejectedValue(new Error('offline'));
    const { rerender } = renderHook(({ count }: { count: number }) => useWarmAhead(count, uriOf, { ahead: 50, batch: 20 }), { initialProps: { count: 10 } });
    await settle();
    expect(asked().flat()).toHaveLength(10);
    rerender({ count: 30 });
    await settle();
    expect(asked().flat()).toHaveLength(30);
  });

  it('asks for nothing it was told to leave, and tries it again later', async () => {
    let open = false;
    const { result } = renderHook(() => useWarmAhead(5, (index) => (open ? `p${index}` : null)));
    await settle();
    expect(prefetch).not.toHaveBeenCalled();
    open = true;
    act(() => result.current(1));
    await settle();
    expect(asked().flat()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('stops when the list goes away', async () => {
    const { unmount } = renderHook(() => useWarmAhead(500, uriOf, { delay: 100 }));
    unmount();
    await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    expect(prefetch).not.toHaveBeenCalled();
  });
});
