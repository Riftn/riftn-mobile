import { act, renderHook } from '@testing-library/react-native';

const mockDisk: Record<string, string> = {};
jest.mock('../../libs/storage', () => ({ storage: {
  getString: (key: string) => mockDisk[key],
  set: (key: string, value: string) => { mockDisk[key] = value; },
  delete: (key: string) => { delete mockDisk[key]; },
} }));
let mockDraftUser: { address: string } | null = { address: 'alice' };
jest.mock('../../context/AuthContext', () => ({ useUser: () => mockDraftUser }));

import { useAccountDraftKey, useDraftState, useStoredDraftState, accountDraftKey } from '../../hooks/useDraftState';
import { useDraft, useDraftText } from '../../hooks/useDraft';
import { __resetDraftCacheForTests, dmDraftKey, readDraft } from '../../libs/draft-cache';

beforeEach(() => { mockDraftUser = { address: 'alice' }; for (const key of Object.keys(mockDisk)) delete mockDisk[key]; __resetDraftCacheForTests(); });
it('restores guest fields after restart and keeps signed-in drafts separate', () => {
  mockDraftUser = null;
  const first = renderHook(() => useDraftState('comment:42:text', ''));
  act(() => first.result.current[1]('  guest reply\n '));
  first.unmount();
  __resetDraftCacheForTests();
  const next = renderHook(() => ({ field: useDraftState('comment:42:text', ''), key: useAccountDraftKey('comment:42:text') }));
  expect(next.result.current.field[0]).toBe('  guest reply\n ');
  expect(next.result.current.key).toBe('guest|comment:42:text');
  mockDraftUser = { address: 'alice' };
  next.rerender({});
  expect(next.result.current.field[0]).toBe('');
});
it('restores exact text after a new app storage load', () => {
  const key = accountDraftKey('alice', 'room:one');
  const first = renderHook(() => useStoredDraftState(key, ''));
  act(() => first.result.current[1]('  unfinished\n\n'));
  first.unmount(); __resetDraftCacheForTests();
  const next = renderHook(() => useStoredDraftState(key, ''));
  expect(next.result.current[0]).toBe('  unfinished\n\n');
});
it('isolates account and conversation changes without overwriting saved work', () => {
  let key = accountDraftKey('alice', 'one');
  const field = renderHook(() => useStoredDraftState(key, ''));
  act(() => field.result.current[1]('alice draft'));
  const oldSetter = field.result.current[1];
  key = accountDraftKey('bob', 'one');
  field.rerender({});
  expect(field.result.current[0]).toBe('');
  act(() => field.result.current[1]('bob draft'));
  act(() => oldSetter(''));
  expect(field.result.current[0]).toBe('bob draft');
});
it('retains failed submission, ignores late defaults, and clears after success', async () => {
  const key = accountDraftKey('alice', 'form');
  const field = renderHook(() => useStoredDraftState(key, ''));
  act(() => field.result.current[1]('draft'));
  act(() => field.result.current[1].initialize('server'));
  expect(field.result.current[0]).toBe('draft');
  try { await Promise.reject(new Error('offline')); field.result.current[1].clear(); } catch { /* retain */ }
  expect(JSON.parse(readDraft(key!)).value).toBe('draft');
  await Promise.resolve(); act(() => field.result.current[1].clear());
  expect(readDraft(key!)).toBe('');
});

it('successful submission preserves typing entered while it was pending', () => {
  const key = accountDraftKey('alice', 'room');
  const field = renderHook(() => useStoredDraftState(key, ''));
  act(() => field.result.current[1]('first'));
  act(() => field.result.current[1]('next'));
  act(() => field.result.current[1].complete('first', ''));
  expect(field.result.current[0]).toBe('next');
  expect(JSON.parse(readDraft(key!)).value).toBe('next');
});

it.each(['dm:peer', 'public:composer', 'comment:post:reply', 'post:new:article', 'assistant:conversation', 'editor:project:clip', 'community:form', 'work:job:proof', 'store:listing:title'])(
  'restores %s independently after navigation and a fresh storage load', (scope) => {
    let key = accountDraftKey('alice', scope);
    const first = renderHook(() => useStoredDraftState(key, ''));
    act(() => first.result.current[1]('  unfinished\n '));
    key = accountDraftKey('bob', scope);
    first.rerender({}); expect(first.result.current[0]).toBe('');
    act(() => first.result.current[1]('another account'));
    first.unmount(); __resetDraftCacheForTests();
    const restored = renderHook(() => useStoredDraftState(accountDraftKey('alice', scope), ''));
    expect(restored.result.current[0]).toBe('  unfinished\n ');
    act(() => restored.result.current[1].initialize('late server default'));
    expect(restored.result.current[0]).toBe('  unfinished\n ');
    act(() => restored.result.current[1].complete('  unfinished\n ', ''));
    expect(readDraft(accountDraftKey('alice', scope)!)).toBe('');
    expect(JSON.parse(readDraft(accountDraftKey('bob', scope)!)).value).toBe('another account');
  },
);

it('mirrors the DM composer only for the current viewer and clears after send', () => {
  const key = dmDraftKey('Alice', 'Bob');
  const composer = renderHook(() => useDraft(key));
  const preview = renderHook(() => useDraftText(key));
  act(() => composer.result.current[1]('unfinished'));
  expect(preview.result.current).toBe('unfinished');
  mockDraftUser = { address: 'carol' };
  preview.rerender(undefined);
  expect(preview.result.current).toBe('');
  mockDraftUser = null;
  preview.rerender(undefined);
  expect(preview.result.current).toBe('');
  mockDraftUser = { address: 'ALICE' };
  preview.rerender(undefined);
  expect(preview.result.current).toBe('unfinished');
  act(() => { composer.result.current[1].complete('unfinished', ''); });
  expect(preview.result.current).toBe('');
});
