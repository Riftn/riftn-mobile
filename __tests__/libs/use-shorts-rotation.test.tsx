
import { renderHook, waitFor } from '@testing-library/react-native';
import { useShortsRotation, type ShortsHistoryStore } from '../../hooks/useShortsRotation';

const pool = Array.from({ length: 40 }, (_, i) => ({ tokenId: i + 1, postType: 'video', videoDuration: 120 }));

it('preserves the draw on rerenders and extends it without moving the first carousel', async () => {
  const storage = new Map<string, string>();
  const store: ShortsHistoryStore = { read: async key => storage.get(key) ?? null,
    write: async (key, value) => { storage.set(key, value); } };
  let count = 1;
  let visit = 'entry-one';
  const { result, rerender } = renderHook(() =>
    useShortsRotation(pool, count, visit, 'viewer', store, true, false));
  await waitFor(() => expect(result.current.batches).toHaveLength(1));
  const first = result.current.batches[0].map(item => item.tokenId);
  count = 2;
  rerender(undefined);
  await waitFor(() => expect(result.current.batches).toHaveLength(2));
  expect(result.current.batches[0].map(item => item.tokenId)).toEqual(first);
  expect(new Set(result.current.batches.flat().map(item => item.tokenId)).size).toBe(20);

  count = 1;
  visit = 'entry-two';
  rerender(undefined);
  await waitFor(() => expect(result.current.batches).toHaveLength(1));
  expect(result.current.batches[0].some(item => first.includes(item.tokenId))).toBe(false);
});

it('continues to render if device storage is unavailable', async () => {
  const store: ShortsHistoryStore = { read: async () => { throw new Error('unavailable'); },
    write: async () => { throw new Error('unavailable'); } };
  const { result } = renderHook(() => useShortsRotation(pool, 1, 'visit', 'viewer', store, true, false));
  await waitFor(() => expect(result.current.batches[0]).toHaveLength(10));
});

it('never shows the previous viewers selection while a new history read is pending', async () => {
  let resolveRead: ((value: string | null) => void) | undefined;
  const store: ShortsHistoryStore = { read: async key => key === 'first' ? null : new Promise(resolve => { resolveRead = resolve; }),
    write: async () => {} };
  let viewer = 'first';
  const { result, rerender } = renderHook(() =>
    useShortsRotation(pool, 1, viewer, viewer, store, true, false));
  await waitFor(() => expect(result.current.batches).toHaveLength(1));
  viewer = 'second';
  rerender(undefined);
  expect(result.current.batches).toEqual([]);
  resolveRead?.(null);
  await waitFor(() => expect(result.current.batches).toHaveLength(1));
});

it('says rows are pending until the pool has nothing more to give', async () => {
  const store: ShortsHistoryStore = { read: async () => null, write: async () => {} };
  let items = [] as typeof pool;
  let ready = false;
  let exhausted = false;
  const { result, rerender } = renderHook(() => useShortsRotation(items, 2, 'visit', 'viewer', store, ready, exhausted));
  expect(result.current.pending).toBe(true);
  items = pool.slice(0, 12);
  ready = true;
  rerender(undefined);
  await waitFor(() => expect(result.current.batches).toHaveLength(1));
  // One full row so far and more pages to come: the second row is still held.
  expect(result.current.pending).toBe(true);
  exhausted = true;
  rerender(undefined);
  await waitFor(() => expect(result.current.pending).toBe(false));
  expect(result.current.batches.length).toBeGreaterThanOrEqual(1);
});

it('stops holding rows when nothing came back at all', async () => {
  const store: ShortsHistoryStore = { read: async () => null, write: async () => {} };
  const { result } = renderHook(() => useShortsRotation([], 1, 'visit', 'viewer', store, true, true));
  await waitFor(() => expect(result.current.pending).toBe(false));
  expect(result.current.batches).toEqual([]);
});
