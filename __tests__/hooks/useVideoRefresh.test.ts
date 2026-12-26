import { act, renderHook } from '@testing-library/react-native';
import { useVideoRefresh } from '../../hooks/useVideoRefresh';
import { byAuthor } from '../../libs/author-search';

const row = (tokenId: number, minterUsername = 'dj', category = 'music', postType = 'video') =>
  ({ tokenId, minterUsername, category, postType, isUnlocked: false });
const initial = { page: 1, items: [row(1)], hasMore: true };
function setup(fetchPage: (page: number) => Promise<typeof initial>) {
  return renderHook(({ scope }: { scope: string | null }) =>
    useVideoRefresh(scope, initial, fetchPage, items =>
      byAuthor(items, 'dj').filter(item => item.category === 'music')),
  { initialProps: { scope: 'viewer/dj/music' as string | null } });
}

it('advances on repeated refresh, scroll and refresh again without replaying videos', async () => {
  const calls: number[] = [];
  const { result } = setup(async page => {
    calls.push(page);
    return { page, items: [row(1), row(page), row(page)], hasMore: page < 5 };
  });
  for (const page of [2, 3, 4, 5]) {
    await act(async () => { await result.current.advance(page === 4); });
    expect(result.current.results?.items).toEqual(page === 4 ? [row(3), row(4)] : [row(page)]);
  }
  await act(async () => { await result.current.advance(); });
  expect(result.current.notice).toBe('end');
  expect(calls).toEqual([2, 3, 4, 5]);
});

it('bounds sparse searches, keeps locks and resumes after filtered or duplicate pages', async () => {
  const { result } = setup(async page => ({
    page, hasMore: page < 6,
    items: page === 5 ? [row(5)] : [row(1), row(2, 'other'), row(3, 'dj', 'news'), row(4, 'dj', 'music', 'image')],
  }));
  await act(async () => { await result.current.advance(); });
  expect(result.current.results).toMatchObject({ page: 4, items: initial.items });
  expect(result.current.notice).toBe('more');
  await act(async () => { await result.current.advance(); });
  expect(result.current.results?.items).toEqual([row(5)]);
  await act(async () => { await result.current.advance(); });
  expect(result.current.results?.items).toEqual([row(5)]);
  expect(result.current.notice).toBe('end');
});

it('retains the last good page offline and retries the failed cursor', async () => {
  const calls: number[] = [];
  const { result } = setup(async page => {
    calls.push(page);
    if (calls.length === 2) throw new Error('offline');
    return { page, items: [row(page)], hasMore: true };
  });
  await act(async () => { await result.current.advance(); });
  await act(async () => { await result.current.advance(); });
  expect(result.current.notice).toBe('error');
  expect(result.current.results?.items).toEqual([row(2)]);
  await act(async () => { await result.current.advance(); });
  expect(calls).toEqual([2, 3, 3]);
});

it('ignores concurrent triggers and late replies after scope changes or clear', async () => {
  let release!: () => void;
  const calls: number[] = [];
  const { result, rerender } = setup(async page => {
    calls.push(page);
    await new Promise<void>(resolve => { release = resolve; });
    return { page, items: [row(2)], hasMore: true };
  });
  let pending!: Promise<void>;
  act(() => { pending = result.current.advance(); void result.current.advance(); });
  rerender({ scope: 'another viewer or filter' });
  await act(async () => { release(); await pending; });
  expect(result.current.results).toBeNull();
  rerender({ scope: null });
  await act(async () => { await result.current.advance(); });
  expect(calls).toEqual([2]);
});

it('resets the cursor on a new scope and rejects callbacks from the old search', async () => {
  const calls: number[] = [];
  const { result, rerender } = setup(async page => {
    calls.push(page);
    return { page, items: [row(page)], hasMore: true };
  });
  await act(async () => { await result.current.advance(); });
  const previous = result.current.advance;
  rerender({ scope: 'viewer/dj/new-filter' });
  expect(result.current.results).toBeNull();
  await act(async () => { await previous(); await result.current.advance(); });
  expect(calls).toEqual([2, 2]);
});
