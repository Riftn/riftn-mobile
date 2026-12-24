import { act, renderHook } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { useKeyboardRide } from '../../hooks/useKeyboardRide';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaInsetsContext: require('react').createContext({ bottom: 34 }),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Keyboard: { addListener: jest.fn(), metrics: jest.fn(), isVisible: () => true },
  Dimensions: { get: () => ({ width: 360, height: 800 }) },
  StyleSheet: { flatten: (style: unknown) => style },
}));
jest.mock('react-native-reanimated', () => ({
  Easing: { bezier: jest.fn() },
  useSharedValue: (value: number) => ({ value }),
  useDerivedValue: (read: () => number) => ({ get value() { return read(); } }),
  withTiming: (value: number) => value,
}));

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('tracks iOS Public Chat frame changes without another show or a stale correction', () => {
  jest.useFakeTimers();
  const listeners = new Map<string, Set<(event: any) => void>>();
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
    const group = listeners.get(name) ?? new Set();
    listeners.set(name, group);
    group.add(listener);
    return { remove: () => { group.delete(listener); } } as ReturnType<typeof Keyboard.addListener>;
  });
  const opened = { screenX: 0, screenY: 500, height: 300, width: 360 };
  jest.mocked(Keyboard.metrics).mockReturnValue(opened);
  const emit = (name: string, screenY: number) => act(() => {
    const endCoordinates = { ...opened, screenY, height: 800 - screenY };
    listeners.get(name)?.forEach(listener => listener({ endCoordinates, duration: 200 }));
  });
  const { result, unmount } = renderHook(() => useKeyboardRide());
  (result.current.ref as any).current = {
    measureInWindow: (done: any) => done(0, 766 - result.current.lift.value - 120, 360, 120),
  };
  emit('keyboardDidShow', 500);
  expect(result.current.lift.value).toBe(266);
  emit('keyboardWillChangeFrame', 456);
  act(() => jest.advanceTimersByTime(600));
  expect(result.current.lift.value).toBe(310);
  emit('keyboardDidChangeFrame', 500);
  expect(result.current.lift.value).toBe(266);
  emit('keyboardWillHide', 800);
  emit('keyboardWillChangeFrame', 456);
  expect(result.current.lift.value).toBe(0);
  unmount();
  expect(listeners.get('keyboardWillChangeFrame')?.size).toBe(0);
});
