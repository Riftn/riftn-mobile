jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
import { act, renderHook } from '@testing-library/react-native';
import { Keyboard, Platform } from 'react-native';
import KeyboardSpace, { useKeyboardSpace, useKeyedHeight } from '../../components/ui/KeyboardSpace';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { addListener: jest.fn(), metrics: jest.fn(), isVisible: jest.fn(() => false) },
  Dimensions: { get: () => ({ width: 360, height: 800 }) },
  StyleSheet: { flatten: (style: unknown) => style },
  useWindowDimensions: () => ({ width: 360, height: 800 }),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'View' },
  Easing: { out: () => undefined, cubic: undefined },
  useSharedValue: (value: number) => require('react').useRef({ value }).current,
  useAnimatedStyle: (read: () => unknown) => read(),
  withTiming: (value: number) => value,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 40, bottom: 24, left: 0, right: 0 }) }));

const listeners = new Map<string, (event?: any) => void>();

beforeEach(() => {
  listeners.clear();
  jest.mocked(Keyboard.addListener).mockImplementation((name: any, listener: any) => {
    listeners.set(name, listener);
    return { remove: () => listeners.delete(name) } as any;
  });
});
const keysUp = (height: number) => act(() => listeners.get('keyboardDidShow')?.({ endCoordinates: { height } }));

it('makes room for the keys on Android and gives it back', () => {
  (Platform as { OS: string }).OS = 'android';
  const { result, unmount } = renderHook(() => useKeyboardSpace());
  expect(result.current.value).toBe(0);
  keysUp(300);
  expect(result.current.value).toBe(300);
  act(() => listeners.get('keyboardDidHide')?.());
  expect(result.current.value).toBe(0);
  unmount();
  expect(listeners.size).toBe(0);
});

it('adds the bar under a page that does not pad itself by it', () => {
  (Platform as { OS: string }).OS = 'android';
  const { result } = renderHook(() => useKeyboardSpace(true));
  keysUp(300);
  expect(result.current.value).toBe(324);
});

it('stays out of the way on the iPhone', () => {
  (Platform as { OS: string }).OS = 'ios';
  expect(KeyboardSpace({})).toBeNull();
  const { result } = renderHook(() => useKeyboardSpace());
  expect(listeners.size).toBe(0);
  expect(result.current.value).toBe(0);
});

it('never grows a drawer past the clock', () => {
  (Platform as { OS: string }).OS = 'android';
  const { result, rerender } = renderHook(() => useKeyedHeight(500));
  expect((result.current as any).height).toBe(500);
  keysUp(5000);
  rerender({});
  expect((result.current as any).height).toBe(752);
});
