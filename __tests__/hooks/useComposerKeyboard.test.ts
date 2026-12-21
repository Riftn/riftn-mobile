import { act, renderHook } from '@testing-library/react-native';
import { Keyboard, Platform } from 'react-native';
import React from 'react';
import { SheetTopContext, useComposerKeyboard } from '../../hooks/useComposerKeyboard';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaInsetsContext: require('react').createContext(null),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { addListener: jest.fn(), metrics: jest.fn() },
  Dimensions: { get: () => ({ width: 360, height: 800 }) },
  useWindowDimensions: () => ({ width: 360, height: 800 }),
  StyleSheet: { flatten: (style: any) => style },
}));

describe('live composer keyboard geometry', () => {
  const listeners: Record<string, (event?: any) => void> = {};
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
      listeners[name] = listener;
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('responds to parent resize even when window dimensions do not change, then restores on dismiss', () => {
    const { result, rerender } = renderHook<ReturnType<typeof useComposerKeyboard>, { height: number }>(({ height }) => useComposerKeyboard(height), {
      initialProps: { height: 800 },
    });
    let bottom = 774;
    (result.current.ref as any).current = {
      measureInWindow: (done: any) => done(0, bottom - 48, 360, 48),
    };
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 500 } }));
    expect(result.current.lift).toBe(282);

    // Native adjustResize lands after the initial keyboard event.
    bottom = 192;
    rerender({ height: 500 });
    expect(result.current.lift).toBe(-18);

    bottom = 492;
    act(() => result.current.onLayout());
    expect(result.current.lift).toBe(-18);
    act(() => listeners.keyboardDidHide());
    expect(result.current.lift).toBe(0);
  });

  it('ignores a measurement returning after keyboard dismissal', () => {
    const { result } = renderHook(() => useComposerKeyboard(800));
    let finish: any;
    (result.current.ref as any).current = { measureInWindow: (done: any) => { finish = done; } };
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 500 } }));
    act(() => listeners.keyboardDidHide());
    act(() => finish(0, 726, 360, 48));
    expect(result.current.lift).toBe(0);
  });
});

describe('docked composer keyboard geometry', () => {
  let listeners: Record<string, (event?: any) => void> = {};
  beforeEach(() => {
    listeners = {};
    jest.useFakeTimers();
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
      listeners[name] = listener;
      return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('sits flush on the keys from a resting offset, and re-measures once the window settles', () => {
    const { result } = renderHook(() => useComposerKeyboard(0, { gap: 0, restingOffset: 80 }));
    // Resting: 80pt tab-bar margin, composer bottom at 720.
    let bottom = 720;
    (result.current.ref as any).current = {
      measureInWindow: (done: any) => done(0, bottom - 60, 360, 60),
    };
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 480, height: 300 } }));
    expect(result.current.isVisible).toBe(true);
    // Margin drops to the lift: composer bottom = 800 - 320 = 480.
    expect(result.current.lift).toBe(320);

    // A late window resize, with no keyboard event, leaves it floating 24pt up.
    bottom = 456;
    act(() => { jest.advanceTimersByTime(400); });
    expect(result.current.lift).toBe(296);

    act(() => listeners.keyboardDidHide());
    expect(result.current).toMatchObject({ lift: 0, isVisible: false });
  });

  it('falls back to the keyboard height when the composer cannot be measured', () => {
    const { result } = renderHook(() => useComposerKeyboard(0, { gap: 0 }));
    act(() => listeners.keyboardDidShow({ endCoordinates: { screenY: 480, height: 300 } }));
    expect(result.current.lift).toBe(300);
  });

  it('keeps the input above a resized iPhone keyboard through reply and cancellation', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const { result } = renderHook(() => useComposerKeyboard(0, { gap: 0 }));
    let height = 60;
    (result.current.ref as any).current = {
      measureInWindow: (done: any) => done(0, 800 - result.current.lift - height, 360, height),
    };
    const opened = { screenX: 0, screenY: 500, width: 360, height: 300 };
    act(() => listeners.keyboardWillShow({ endCoordinates: opened }));
    height += 52;
    act(() => result.current.onLayout());
    expect(result.current.lift).toBe(300);

    const taller = { ...opened, screenY: 456, height: 344 };
    act(() => listeners.keyboardWillChangeFrame({ endCoordinates: taller }));
    expect(result.current.lift).toBe(344);
    act(() => listeners.keyboardDidChangeFrame({ endCoordinates: taller }));
    jest.mocked(Keyboard.metrics).mockReturnValue(opened);
    act(() => jest.advanceTimersByTime(800));
    jest.mocked(Keyboard.metrics).mockReset();
    height -= 52;
    act(() => result.current.onLayout());
    expect(result.current.lift).toBe(344);

    act(() => listeners.keyboardWillHide());
    act(() => listeners.keyboardDidChangeFrame({ endCoordinates: taller }));
    expect(result.current.lift).toBe(0);
  });

  it('iPhone modal sheet: measures from the sheet top, so the box clears the keys', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    // Sheet starts 55pt down the screen; the box sits at the sheet's bottom
    // (sheet-relative 690..738 = screen 745..793), keys start at screen 500.
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      (React as any)['createElement'](SheetTopContext.Provider, { value: 55 }, children);
    const { result } = renderHook(() => useComposerKeyboard(0, { gap: 0 }), { wrapper });
    (result.current.ref as any).current = { measureInWindow: (done: any) => done(0, 690, 360, 48) };
    act(() => listeners.keyboardWillShow({ endCoordinates: { screenY: 500, height: 300 } }));
    expect(result.current.lift).toBe(293);
  });

  it.each(['android', 'ios'] as const)('fits a composer mounted after the keyboard opened on %s', (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    jest.mocked(Keyboard.metrics).mockReturnValueOnce({ screenX: 0, screenY: 500, width: 360, height: 300 });
    const { result } = renderHook(() => useComposerKeyboard(0, { gap: 0 }));
    // The composer rests 26 points above the screen bottom.
    (result.current.ref as any).current = {
      measureInWindow: (done: any) => done(0, 726 - result.current.lift, 360, 48),
    };
    act(() => result.current.onLayout());
    expect(result.current.lift).toBe(274);
    // On iOS the composer may also have missed willHide during the transition.
    act(() => listeners.keyboardDidHide());
    expect(result.current).toMatchObject({ lift: 0, isVisible: false });
  });

  it('stays down when disabled', () => {
    const { result } = renderHook(() => useComposerKeyboard(0, { enabled: false }));
    expect(listeners.keyboardDidShow).toBeUndefined();
    expect(result.current.lift).toBe(0);
  });
});
