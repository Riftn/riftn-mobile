import React, { useSyncExternalStore } from 'react';
import { act, render } from '@testing-library/react-native';
import { createUnreadJumpCount } from '../../libs/unreadJumpCount';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

it('updates the subscribed capsule without rerendering chat or waking another thread', () => {
  const count = createUnreadJumpCount();
  const other = createUnreadJumpCount();
  const screen = jest.fn();
  const draw = jest.fn();
  const unrelated = jest.fn();
  const stop = other.subscribe(unrelated);
  function Capsule() {
    draw(useSyncExternalStore(count.subscribe, count.getSnapshot, count.getSnapshot));
    return null;
  }
  function Chat() {
    screen();
    return <Capsule />;
  }
  const view = render(<Chat />);
  for (let i = 1; i <= 40; i++) act(() => { count.set(i); count.set(i); });
  expect(draw).toHaveBeenLastCalledWith(40);
  expect(draw).toHaveBeenCalledTimes(41);
  expect(screen).toHaveBeenCalledTimes(1);
  expect(unrelated).not.toHaveBeenCalled();
  view.unmount();
  count.set(0);
  expect(draw).toHaveBeenCalledTimes(41);
  stop();
});
