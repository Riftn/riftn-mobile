import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NavigationContext } from '@react-navigation/native';
import { FeedPlaybackActiveContext } from '../../libs/visualActivity';
import { RETURN_REFRESH_MS, useRefreshOnReturn } from '../../hooks/useRefreshOnReturn';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

function setup(age: number) {
  const refresh = jest.fn();
  let focused = true;
  const onFocus = new Set<() => void>();
  const navigation: any = {
    isFocused: () => focused,
    addListener: (_: string, done: () => void) => { onFocus.add(done); return () => onFocus.delete(done); },
  };
  const List = () => { useRefreshOnReturn(() => Date.now() - age, refresh); return null; };
  const page = (shown: boolean) => (
    <NavigationContext.Provider value={navigation}>
      <FeedPlaybackActiveContext.Provider value={shown}><List /></FeedPlaybackActiveContext.Provider>
    </NavigationContext.Provider>
  );
  let tree!: ReactTestRenderer;
  act(() => { tree = create(page(true)); });
  return {
    refresh,
    show: (shown: boolean) => act(() => tree.update(page(shown))),
    cover: () => { focused = false; },
    focus: () => act(() => { focused = true; onFocus.forEach(done => done()); }),
  };
}

it('leaves the first showing to the list itself', () => {
  expect(setup(RETURN_REFRESH_MS * 2).refresh).not.toHaveBeenCalled();
});

it('asks again when the list comes back into view with an old copy', () => {
  const list = setup(RETURN_REFRESH_MS * 2);
  list.show(false);
  list.show(true);
  expect(list.refresh).toHaveBeenCalledTimes(1);
});

it('asks again when its page is opened again', () => {
  const list = setup(RETURN_REFRESH_MS * 2);
  list.focus();
  expect(list.refresh).toHaveBeenCalledTimes(1);
});

it('keeps a copy that is only seconds old', () => {
  const list = setup(1_000);
  list.show(false);
  list.show(true);
  list.focus();
  expect(list.refresh).not.toHaveBeenCalled();
});

it('waits for the page when another one is on top', () => {
  const list = setup(RETURN_REFRESH_MS * 2);
  list.cover();
  list.show(false);
  list.show(true);
  expect(list.refresh).not.toHaveBeenCalled();
  list.focus();
  expect(list.refresh).toHaveBeenCalledTimes(1);
});
