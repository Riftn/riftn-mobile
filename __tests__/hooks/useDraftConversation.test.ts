import { act, renderHook } from '@testing-library/react-native';
const mockDisk: Record<string, string> = {};
jest.mock('../../libs/storage', () => ({ storage: {
  getString: (key: string) => mockDisk[key],
  set: (key: string, value: string) => { mockDisk[key] = value; },
  delete: (key: string) => { delete mockDisk[key]; },
} }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'alice' }) }));
import { useDraftConversation } from '../../hooks/useDraftConversation';
import { __forgetVisitsForTests } from '../../libs/assistant-visit';
import { useDraftState } from '../../hooks/useDraftState';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';

function useComposer() {
  const session = useDraftConversation();
  const [text, setText] = useDraftState(`assistant:${session.draft}:input`, '');
  return { ...session, text, setText };
}
beforeEach(() => { for (const key of Object.keys(mockDisk)) delete mockDisk[key]; __resetDraftCacheForTests(); __forgetVisitsForTests(); });

it('keeps typing while the first request receives its conversation id, including after reload', () => {
  const first = renderHook(useComposer);
  act(() => first.result.current.setText('  first\n'));
  const draft = first.result.current.draft;
  act(() => first.result.current.assign('server-one'));
  expect(first.result.current.draft).toBe(draft);
  act(() => first.result.current.setText('next unfinished question'));
  first.unmount(); __resetDraftCacheForTests();
  const restored = renderHook(useComposer);
  expect(restored.result.current.id).toBe('server-one');
  expect(restored.result.current.text).toBe('next unfinished question');
});

it('keeps a late first-request response attached to its original draft', () => {
  const field = renderHook(useComposer);
  act(() => field.result.current.setText('first question'));
  const assignFirst = field.result.current.assign;
  act(() => field.result.current.start());
  act(() => field.result.current.setText('second question'));
  act(() => assignFirst('server-one'));
  expect(field.result.current.id).toBeNull();
  expect(field.result.current.text).toBe('second question');
  act(() => field.result.current.select('server-one'));
  expect(field.result.current.text).toBe('first question');
});

describe('a new visit', () => {
  const day = 24 * 60 * 60 * 1000;
  afterEach(() => { jest.restoreAllMocks(); });

  it('keeps the conversation while somebody is around', () => {
    const first = renderHook(useDraftConversation);
    act(() => first.result.current.select('one'));
    first.unmount();
    const back = renderHook(useDraftConversation);
    expect(back.result.current.id).toBe('one');
    expect(back.result.current.isStale()).toBe(false);
  });

  it('opens on the start page after a day, and the conversation can be opened again', () => {
    const first = renderHook(useDraftConversation);
    act(() => first.result.current.select('one'));
    const later = Date.now() + day + 1000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    expect(first.result.current.isStale()).toBe(true);
    first.unmount();
    jest.spyOn(Date, 'now').mockReturnValue(later + day + 1000);
    const back = renderHook(useDraftConversation);
    expect(back.result.current.id).toBeNull();
    act(() => back.result.current.select('one'));
    expect(back.result.current.id).toBe('one');
  });

  it('opens on the start page after the app was closed', () => {
    const first = renderHook(useDraftConversation);
    act(() => first.result.current.select('one'));
    first.unmount();
    __forgetVisitsForTests();
    expect(renderHook(useDraftConversation).result.current.id).toBeNull();
  });

  it('leaves the other tools alone', () => {
    const first = renderHook(() => useDraftConversation('creator'));
    act(() => first.result.current.select('one'));
    first.unmount();
    __forgetVisitsForTests();
    expect(renderHook(() => useDraftConversation('creator')).result.current.id).toBe('one');
  });
});
