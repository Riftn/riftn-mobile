import { act, renderHook } from '@testing-library/react-native';
import { useSettledVideoSource } from '../../hooks/useSettledVideoSource';

describe('settled video preloading', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('loads a warm Short without a second delay and keeps its source on landing', async () => {
    const player = { replaceAsync: jest.fn().mockResolvedValue(undefined) };
    const ready = jest.fn();
    const { rerender } = renderHook<void, { active: boolean }>(({ active }) =>
      useSettledVideoSource(player, 'clip', active, ready, undefined, undefined, true, 0),
    { initialProps: { active: false } });
    expect(player.replaceAsync).toHaveBeenCalledWith('clip');
    await act(async () => {});
    expect(ready).not.toHaveBeenCalled();
    rerender({ active: true });
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
  });

  it('adopts an already buffered feed source without replacing it', async () => {
    const player = { replaceAsync: jest.fn(), currentTime: 42 };
    const session = { loadedSource: 'clip' };
    renderHook(() => useSettledVideoSource(player, 'clip', true, jest.fn(), undefined, session));
    await act(async () => {});
    expect(player.replaceAsync).not.toHaveBeenCalled();
    expect(player.currentTime).toBe(42);
  });

  it('keeps a shared player loaded when its cell is out of range for one render', async () => {
    const player = { replaceAsync: jest.fn().mockResolvedValue(undefined) };
    const session = { loadedSource: 'clip' as string | null, claims: [{}] };
    const { rerender } = renderHook<void, { source: string | null }>(({ source }) =>
      useSettledVideoSource(player, source, !!source, jest.fn(), undefined, session),
      { initialProps: { source: 'clip' as string | null } });
    rerender({ source: null });
    act(() => jest.advanceTimersByTime(50));
    rerender({ source: 'clip' });
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(player.replaceAsync).not.toHaveBeenCalled();
    rerender({ source: null });
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(player.replaceAsync.mock.calls).toEqual([[null]]);
  });

  it('never empties a player another surface still shows', async () => {
    const player = { replaceAsync: jest.fn().mockResolvedValue(undefined) };
    const session = { loadedSource: 'clip' as string | null, claims: [{}, {}] };
    renderHook(() => useSettledVideoSource(player, null, false, jest.fn(), undefined, session));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(player.replaceAsync).not.toHaveBeenCalled();
  });

  it('loads again when another surface emptied the shared player', async () => {
    const player = { replaceAsync: jest.fn().mockResolvedValue(undefined) };
    const session = { loadedSource: 'clip' as string | null, claims: [{}] };
    const { rerender } = renderHook<void, { active: boolean }>(({ active }) =>
      useSettledVideoSource(player, 'clip', active, jest.fn(), undefined, session),
      { initialProps: { active: false } });
    session.loadedSource = null;
    rerender({ active: true });
    await act(async () => {});
    expect(player.replaceAsync.mock.calls).toEqual([['clip']]);
  });

  it('reports a rejected active source so recovery can reload the unchanged URL', async () => {
    const player = { replaceAsync: jest.fn().mockRejectedValue(new Error('offline')) };
    const error = jest.fn();
    renderHook(() => useSettledVideoSource(player, 'clip', true, jest.fn(), error));
    await act(async () => {});
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('serializes a slow preload before attaching the newly active source', async () => {
    let finish!: () => void;
    const player = { replaceAsync: jest.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue(undefined) };
    const ready = jest.fn();
    const { rerender } = renderHook<void, { source: string }>(({ source }) => useSettledVideoSource(player, source, true, ready), { initialProps: { source: 'old' } });
    rerender({ source: 'new' });
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(player.replaceAsync.mock.calls).toEqual([['old'], ['new']]);
    expect(ready).toHaveBeenCalledTimes(1);
  });

  it('cancels skipped neighbours and unloads retained distant cells', async () => {
    const player = { replaceAsync: jest.fn().mockResolvedValue(undefined) };
    const ready = jest.fn();
    const { rerender } = renderHook<void, { source: string | null; active: boolean }>(({ source, active }) =>
      useSettledVideoSource(player, source, active, ready),
      { initialProps: { source: 'first' as string | null, active: false } });
    act(() => jest.advanceTimersByTime(100));
    rerender({ source: 'second', active: false });
    act(() => jest.advanceTimersByTime(400));
    expect(player.replaceAsync.mock.calls).toEqual([['second']]);
    rerender({ source: 'second', active: true });
    await act(async () => {});
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    expect(ready).toHaveBeenCalledTimes(1);
    rerender({ source: null, active: false });
    expect(player.replaceAsync).toHaveBeenLastCalledWith(null);
  });

  it('does not restart a departed page when loading finishes', async () => {
    let resolveLoad!: () => void;
    const player = { replaceAsync: jest.fn(() => new Promise<void>(resolve => { resolveLoad = resolve; })) };
    const ready = jest.fn();
    const { rerender } = renderHook<void, { active: boolean }>(({ active }) =>
      useSettledVideoSource(player, 'clip', active, ready), { initialProps: { active: true } });
    rerender({ active: false });
    await act(async () => resolveLoad());
    expect(ready).not.toHaveBeenCalled();
  });
});
