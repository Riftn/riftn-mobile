import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { useComposerTray } from '../../hooks/useComposerTray';

let mockShown: (() => void) | null = null;
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: {
    dismiss: jest.fn(),
    addListener: jest.fn((_name: string, listener: () => void) => {
      mockShown = listener;
      return { remove: () => { mockShown = null; } };
    }),
  },
  StyleSheet: { flatten: (style: unknown) => style },
}));

const laidOut = (height: number) => ({ nativeEvent: { layout: { height } } }) as never;

function setup() {
  const lift = { raise: jest.fn(), lower: jest.fn() };
  const view = renderHook(() => useComposerTray(lift));
  act(() => view.result.current.show());
  act(() => view.result.current.onLayout(laidOut(200)));
  return { lift, view };
}

beforeEach(() => { jest.useFakeTimers(); mockShown = null; jest.mocked(Keyboard.dismiss).mockClear(); });
afterEach(() => { jest.useRealTimers(); });

it('takes over from the keys only once it has its size', () => {
  const lift = { raise: jest.fn(), lower: jest.fn() };
  const { result } = renderHook(() => useComposerTray(lift));
  act(() => result.current.show());
  expect(result.current.drawn).toBe(true);
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  act(() => result.current.onLayout(laidOut(200)));
  expect(lift.raise).toHaveBeenCalledWith(200);
  expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
});

it('stays under the box until the keys have covered it', () => {
  const { lift, view } = setup();
  act(() => view.result.current.closeForKeys());
  expect(view.result.current.open).toBe(false);
  expect(view.result.current.drawn).toBe(true);
  expect(lift.lower).not.toHaveBeenCalled();
  act(() => mockShown?.());
  act(() => { jest.advanceTimersByTime(400); });
  expect(lift.lower).toHaveBeenCalledTimes(1);
  act(() => { jest.advanceTimersByTime(400); });
  expect(view.result.current.drawn).toBe(false);
});

it('goes down by itself when no keys come', () => {
  const { lift, view } = setup();
  act(() => view.result.current.closeForKeys());
  act(() => { jest.advanceTimersByTime(1200); });
  expect(lift.lower).toHaveBeenCalledTimes(1);
  expect(view.result.current.drawn).toBe(false);
});

it('comes back up when asked again on its way down', () => {
  const { lift, view } = setup();
  act(() => view.result.current.close());
  act(() => view.result.current.show());
  expect(lift.raise).toHaveBeenLastCalledWith(200);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(view.result.current.open).toBe(true);
});

it('lets the lines down when the box goes away with it out', () => {
  const { lift, view } = setup();
  view.unmount();
  expect(lift.lower).toHaveBeenCalledTimes(1);
});
