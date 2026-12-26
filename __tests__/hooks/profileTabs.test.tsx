import { act, renderHook } from '@testing-library/react-native';
import { useSteadyTabs } from '../../components/Profile/useProfileContentCounts';
import { PANE_ART_WAIT_MS, usePaneHandover } from '../../components/Profile/usePaneHandover';

jest.mock('../../hooks/usePinnedPosts', () => ({ useProfilePins: () => ({}) }));
jest.mock('../../hooks/useCards', () => ({ useCardBinder: () => ({}), useCardCount: () => ({}) }));
jest.mock('../../services/bookmark.service', () => ({ getPublicPlaylists: async () => [] }));
jest.mock('../../libs', () => ({ apiClient: {} }));

const tabs = (...keys: string[]) => keys.map((key) => ({ key }));
const keys = (list: { key: string }[]) => list.map((tab) => tab.key).join();

describe('profile tabs keep their places', () => {
  it('holds the first settled order when counts change it, and adds new tabs at the end', () => {
    const hook = renderHook((p: { list: { key: string }[]; settled: boolean; address: string }) => (
      useSteadyTabs(p.list, p.settled, p.address)
    ), { initialProps: { list: tabs('home', 'videos', 'images'), settled: false, address: 'a' } });
    hook.rerender({ list: tabs('home', 'images', 'videos'), settled: true, address: 'a' });
    expect(keys(hook.result.current)).toBe('home,images,videos');
    hook.rerender({ list: tabs('home', 'music', 'videos', 'images'), settled: true, address: 'a' });
    expect(keys(hook.result.current)).toBe('home,images,videos,music');
    hook.rerender({ list: tabs('home', 'videos', 'images'), settled: true, address: 'b' });
    expect(keys(hook.result.current)).toBe('home,videos,images');
  });
});

describe('changing profile tab', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const open = () => renderHook((p: { active: string; panes: string[] }) => (
    usePaneHandover('a', p.active, p.panes)
  ), { initialProps: { active: 'home', panes: ['home'] } });

  it('keeps the old tab on screen until the new one has drawn its pictures', () => {
    const hook = open();
    hook.rerender({ active: 'videos', panes: ['home', 'videos'] });
    expect(hook.result.current.shown).toBe('home');
    act(() => { hook.result.current.onArt('videos', 'avatar'); jest.advanceTimersByTime(60); });
    expect(hook.result.current.shown).toBe('home');
    act(() => { hook.result.current.onArt('videos', 'cover'); jest.advanceTimersByTime(60); });
    expect(hook.result.current.shown).toBe('videos');
  });

  it('never waits longer than the limit, and a tab seen before changes at once', () => {
    const hook = open();
    hook.rerender({ active: 'videos', panes: ['home', 'videos'] });
    act(() => { jest.advanceTimersByTime(PANE_ART_WAIT_MS + 1); });
    expect(hook.result.current.shown).toBe('videos');
    hook.rerender({ active: 'home', panes: ['home', 'videos'] });
    expect(hook.result.current.shown).toBe('home');
  });
});
