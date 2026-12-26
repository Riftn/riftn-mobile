import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LiveScrubBar } from '../../components/LiveViewer/LiveScrubBar';
import { snapFor, type LiveTimeshift, type TimeshiftSnap } from '../../libs/liveTimeshift';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock('../../libs/jsx/tone', () => ({ KeepDarkScope: ({ children }: any) => children }));
jest.mock('../../components/common/LiveDot', () => ({ LiveDot: 'LiveDot' }));
const mockTouch: { current: any } = { current: null };
jest.mock('../../hooks/useScrubGesture', () => ({
  useScrubGesture: (options: any) => {
    mockTouch.current = options;
    return { onLayout: jest.fn(), gesture: {}, touchGuard: {} };
  },
}));
jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  return {
    __esModule: true,
    default: { View: 'View' },
    Easing: { linear: 0, quad: 0, out: () => 0 },
    cancelAnimation: () => undefined,
    useSharedValue: (value: unknown) => useRef({ value }).current,
    useDerivedValue: (read: () => unknown) => ({ value: read() }),
    useAnimatedStyle: (style: () => object) => style(),
    withRepeat: (value: unknown) => value,
    withTiming: (value: unknown) => value,
  };
});
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: ({ children }: any) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: () => 'LIVE' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 34 }) }));
jest.mock('../../components/common/ViewerChrome', () => ({ EDGE: 16 }));
jest.mock('../../libs/haptics', () => ({ haptic: { select: jest.fn() } }));

function mount(first: TimeshiftSnap = snapFor(0, false)) {
  let snap = first;
  const listeners = new Set<() => void>();
  const timeshift: jest.Mocked<LiveTimeshift> = {
    snapshot: jest.fn(() => snap),
    subscribe: jest.fn((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }),
    prepare: jest.fn(), seek: jest.fn(), jump: jest.fn(), goLive: jest.fn(), togglePlay: jest.fn(), dispose: jest.fn(),
  };
  render(<LiveScrubBar timeshift={timeshift} />);
  return { timeshift, show: (next: TimeshiftSnap) => act(() => { snap = next; listeners.forEach(l => l()); }) };
}
const bar = () => screen.getByTestId('live-scrub-bar');
const says = () => bar().props.accessibilityValue.text;

describe('the live timeline', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('answers the touch before anything has loaded', () => {
    const { timeshift } = mount();
    act(() => mockTouch.current.onTouch(0.5));
    expect(says()).toBe('−1:30');
    expect(timeshift.prepare).toHaveBeenCalledTimes(1);
    expect(timeshift.seek).not.toHaveBeenCalled();
  });

  it('goes there when the finger rests, and not again when it lifts there', () => {
    const { timeshift } = mount();
    act(() => { mockTouch.current.onTouch(0.9); mockTouch.current.onScrub(0.7); mockTouch.current.onScrub(0.5); });
    act(() => { jest.advanceTimersByTime(170); });
    expect(timeshift.seek.mock.calls).toEqual([[0.5]]);
    act(() => { mockTouch.current.onCommit(0.5); mockTouch.current.onTouch(null); });
    expect(timeshift.seek).toHaveBeenCalledTimes(1);
  });

  it('catches on live near the end', () => {
    const { timeshift } = mount(snapFor(90, false));
    act(() => { mockTouch.current.onTouch(0.5); mockTouch.current.onScrub(0.98); });
    expect(says()).toBe('LIVE');
    act(() => mockTouch.current.onCommit(0.98));
    expect(timeshift.goLive).toHaveBeenCalledTimes(1);
    expect(timeshift.seek).not.toHaveBeenCalled();
  });

  it('leaves the live alone when the touch was a swipe Home', () => {
    const { timeshift } = mount();
    act(() => mockTouch.current.onTouch(0.4));
    act(() => mockTouch.current.onTouch(null));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(says()).toBe('LIVE');
    expect(timeshift.seek).not.toHaveBeenCalled();
  });

  it('turns a ring until the picked moment is on screen', () => {
    const { show } = mount();
    expect(screen.queryByTestId('live-bar-loading')).toBeNull();
    show({ ...snapFor(60, false), loading: true });
    expect(screen.getByTestId('live-bar-loading')).toBeTruthy();
    expect(says()).toBe('−1:00');
    show(snapFor(61, false));
    expect(screen.queryByTestId('live-bar-loading')).toBeNull();
  });

  it('steps ten seconds for a screen reader', () => {
    const { timeshift } = mount(snapFor(60, false));
    fireEvent(bar(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(timeshift.jump).toHaveBeenCalledWith(-10);
  });
});
