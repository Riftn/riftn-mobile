import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { useProfileRefresh } from '../../hooks/useProfileRefresh';
import { usePanelScrollEvents } from '../../hooks/useFeedScrollLifecycle';
import { __resetScrollActivityForTests, isAnyListScrolling, LIST_QUIET_MS } from '../../libs/scrollActivity';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null) }));

beforeEach(() => { jest.useFakeTimers(); __resetScrollActivityForTests(); });
afterEach(() => { __resetScrollActivityForTests(); jest.useRealTimers(); });

function navigationHarness() {
  let focused = true;
  const events = new Map<string, Set<() => void>>();
  const navigation = {
    isFocused: () => focused,
    addListener(event: string, listener: () => void) {
      const group = events.get(event) ?? new Set<() => void>();
      events.set(event, group);
      group.add(listener);
      return () => { group.delete(listener); };
    },
  };
  return {
    wrapper: ({ children }: { children: React.ReactNode }) => <NavigationContext.Provider value={navigation as any}>{children}</NavigationContext.Provider>,
    focus(value: boolean) {
      focused = value;
      events.get(value ? 'focus' : 'blur')?.forEach(listener => listener());
    },
  };
}

it('releases an interrupted drag on blur and cancels the profile refresh until visible', async () => {
  const nav = navigationHarness();
  const refresh = jest.fn().mockResolvedValue(undefined);
  const begin = jest.fn();
  const hook = renderHook(() => {
    useProfileRefresh('a', refresh);
    return usePanelScrollEvents({ onScrollBeginDrag: begin });
  }, { wrapper: nav.wrapper });
  act(() => hook.result.current.onScrollBeginDrag?.({} as any));
  expect(begin).toHaveBeenCalledTimes(1);
  expect(isAnyListScrolling()).toBe(true);
  act(() => jest.advanceTimersByTime(1800));
  act(() => nav.focus(false));
  expect(isAnyListScrolling()).toBe(false);
  act(() => hook.result.current.onMomentumScrollBegin?.({} as any));
  expect(isAnyListScrolling()).toBe(false);
  act(() => jest.advanceTimersByTime(120_000));
  expect(refresh).not.toHaveBeenCalled();
  act(() => nav.focus(true));
  await act(async () => { jest.advanceTimersByTime(10); });
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() => nav.focus(false));
  act(() => nav.focus(true));
  act(() => jest.advanceTimersByTime(59_000));
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() => hook.result.current.onScrollBeginDrag?.({} as any));
  act(() => jest.advanceTimersByTime(2000));
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() => hook.result.current.onScrollEndDrag?.({} as any));
  await act(async () => { jest.advanceTimersByTime(120 + LIST_QUIET_MS); });
  expect(refresh).toHaveBeenCalledTimes(2);
  hook.unmount();
  act(() => jest.advanceTimersByTime(120_000));
  expect(refresh).toHaveBeenCalledTimes(2);
});
