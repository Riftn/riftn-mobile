import { renderHook } from '@testing-library/react-native';
import { useFeatureCounts, useSavedFeatureRows, useInProgressFeatures, useShippedFeatures } from '../../hooks/useFeatureRequests';

const mockUseQuery = jest.fn();
const mockFetch = jest.fn();
jest.mock('@tanstack/react-query', () => ({ useQuery: (options: unknown) => mockUseQuery(options) ?? {} }));
jest.mock('../../services/supabase', () => {
  const { PostgrestClient } = require('@supabase/postgrest-js');
  return { supabase: new PostgrestClient('https://example.test', { fetch: (...args: unknown[]) => mockFetch(...args) }) };
});
jest.mock('../../libs/ai-consent', () => ({}));
jest.mock('../../libs/build-mentions', () => ({ notifyBuildMentions: jest.fn() }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: '0xABC' }) }));
jest.mock('../../libs/supabase-wallet-client', () => ({
  withWalletHeader: (query: { setHeader: (key: string, value: string) => unknown }, wallet: string) => query.setHeader('x-wallet-address', wallet),
}));
jest.mock('../../libs/toast', () => ({}));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({}) }));
jest.mock('../../services/ai.service', () => ({}));
jest.mock('../../libs/deviceInfo', () => ({}));
jest.mock('../../context/ThemeContext', () => ({}));
jest.mock('../../i18n', () => ({}));
jest.mock('../../libs/storage-upload', () => ({}));

it('uses account-specific keys and limits the queued, shipped and count requests to that account', async () => {
  mockFetch.mockImplementation(async () => new Response('[]', { headers: { 'content-range': '*/0' } }));
  renderHook(() => {
    useInProgressFeatures('0xabc');
    useShippedFeatures('0xabc');
    useFeatureCounts('0xabc');
  });
  for (const [{ queryFn, queryKey }] of mockUseQuery.mock.calls) {
    expect(queryKey.at(-1)).toBe('0xabc');
    await queryFn();
  }
  const urls = mockFetch.mock.calls.map(([url]) => new URL(String(url)));
  expect(urls.map(url => url.searchParams.get('status'))).toEqual([
    'in.(in_progress)', 'in.(completed,shipped)', 'in.(completed,shipped)',
    null, 'not.in.("completed","shipped","declined","in_progress")', 'in.(completed,shipped)',
  ]);
  for (const url of urls) expect(url.searchParams.get('author_wallet_address')).toBe('ilike.0xabc');
});

it('reads the whole of Shipped only when something needs it, and keeps the newest rows on top', () => {
  const row = (id: number, votes = 0) => ({ id: String(id), vote_count: votes });
  const newest = Array.from({ length: 60 }, (_, i) => row(100 - i, 5));
  const all = Array.from({ length: 99 }, (_, i) => row(99 - i));
  mockUseQuery.mockReset();
  mockUseQuery.mockImplementation(({ queryKey, enabled }) => queryKey.includes('first') ? { data: newest } : { data: enabled ? all : undefined });
  const { result, rerender } = renderHook(({ whole }: { whole: boolean }) => useShippedFeatures(undefined, whole), { initialProps: { whole: false } });
  expect(result.current.complete).toBe(false);
  expect(result.current.data).toHaveLength(60);
  rerender({ whole: true });
  expect(result.current.complete).toBe(true);
  expect(result.current.data?.map((r) => r.id)).toEqual(Array.from({ length: 100 }, (_, i) => String(100 - i)));
  expect(result.current.data?.[1]).toMatchObject({ vote_count: 5 });
  mockUseQuery.mockReset();
});

it('scopes every saved batch, restores bookmark order and rejects a failed batch', async () => {
  const ids = Array.from({ length: 103 }, (_, i) => String(i));
  const sizes: number[] = [];
  mockFetch.mockImplementation(async (url, init) => {
    const batch = new URL(String(url)).searchParams.get('id')!.slice(4, -1).split(',');
    expect(new Headers(init.headers).get('x-wallet-address')).toBe('0xabc');
    sizes.push(batch.length);
    return new Response(JSON.stringify(batch.reverse().map(id => ({ id }))));
  });
  renderHook(() => useSavedFeatureRows(ids, true));
  const [{ queryFn, queryKey }] = mockUseQuery.mock.calls.at(-1)!;
  expect(queryKey.at(-1)).toBe('0xabc');
  expect((await queryFn()).map((row: { id: string }) => row.id)).toEqual(ids);
  expect(sizes).toEqual([50, 50, 3]);
  mockFetch.mockResolvedValueOnce(new Response('[]')).mockResolvedValueOnce(
    new Response('{"message":"failed"}', { status: 400 }),
  );
  await expect(queryFn()).rejects.toMatchObject({ message: 'failed' });
});
