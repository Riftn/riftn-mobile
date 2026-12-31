import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ScrollView, View } from 'react-native';
import GlassModal from '../../components/ui/GlassModal';
import DraggableSheet from '../../components/ui/DraggableSheet';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
// The system theme, without the native modules the real provider loads.
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({ isMinimal: false, isLight: false, colors: jest.requireActual('../../theme/colors').systemColors }),
}));
const mockKeyboardListeners: Record<string, (e?: unknown) => void> = {};
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Modal: 'Modal',
  TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios' },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
  Keyboard: {
    addListener: (event: string, listener: (e?: unknown) => void) => {
      mockKeyboardListeners[event] = listener;
      return { remove: jest.fn() };
    },
  },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  Easing: { out: (f: unknown) => f, in: (f: unknown) => f, cubic: (t: number) => t },
}));
let mockFinish: ((done: boolean) => void) | undefined;
let mockScroll: { value: number };
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'AnimatedView', ScrollView: 'ScrollView' },
  useAnimatedRef: () => jest.requireActual('react').useRef(null),
  useAnimatedStyle: (factory: () => unknown) => factory(),
  useSharedValue: (value: number) => jest.requireActual('react').useRef({ value }).current,
  useScrollOffset: (_ref: unknown, offset: { value: number }) => { mockScroll = offset; },
  runOnJS: (fn: unknown) => fn,
  runOnUI: (fn: unknown) => fn,
  cancelAnimation: jest.fn(),
  withSpring: (value: number) => value,
  withTiming: (value: number, _options: unknown, finish?: (done: boolean) => void) => {
    if (finish) mockFinish = finish;
    return value;
  },
  Easing: { out: (fn: unknown) => fn, quad: jest.fn(), cubic: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 44, bottom: 34 }) }));
jest.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
// A chainable stand-in for the gesture builder that keeps its callbacks.
const mockGesture = (kind: string) => {
  const g: any = { kind, cb: {} };
  for (const m of ['enabled', 'hitSlop', 'maxPointers', 'activeOffsetY', 'failOffsetY', 'failOffsetX', 'simultaneousWithExternalGesture']) {
    g[m] = (value: unknown) => { g.cb[m] = value; return g; };
  }
  for (const m of ['onBegin', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) g[m] = (fn: unknown) => { g.cb[m] = fn; return g; };
  return g;
};
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: 'GestureHandlerRootView',
  GestureDetector: 'GestureDetector',
  Gesture: { Native: () => mockGesture('native'), Pan: () => mockGesture('pan') },
}));
jest.mock('../../components/common/SwipeBackBoundary', () => 'SwipeBackBoundary');
jest.mock('../../components/DM/MessageSurface', () => ({ __esModule: true, default: 'MessageSurface' }));
jest.mock('../../components/ui/SheetGlass', () => ({ __esModule: true, default: 'SheetGlass' }));
jest.mock('../../components/common/HoldMenuGlass', () => ({ __esModule: true, default: 'HoldMenuGlass' }));
let mockBackdropBlur: 'ios' | 'android' | null = 'ios';
jest.mock('../../components/ui/SheetBackdrop', () => ({
  __esModule: true, default: 'SheetBackdrop',
  useSheetBackdrop: (active: boolean) => {
    const blur = active ? mockBackdropBlur : null;
    return { blur, blurred: !!blur, scrim: 'rgba(0,0,0,0.3)', light: false };
  },
}));

function panel(screen: ReturnType<typeof render>) {
  const detector = screen.UNSAFE_getAllByType('GestureDetector' as any)
    .find((node) => node.props.gesture.kind === 'pan')!;
  const pan = detector.props.gesture.cb;
  const offset = screen.UNSAFE_getByType(DraggableSheet).props.offset;
  const begin = () => {
    pan.onBegin({ absoluteY: 300, y: 150 });
    pan.onStart();
  };
  const move = (dy: number) => pan.onUpdate({ absoluteY: 300 + dy });
  const end = (velocityY = 0, success = true) => pan.onEnd({ velocityY }, success);
  return { pan, offset, begin, move, end };
}

beforeEach(() => {
  mockFinish = undefined;
  jest.clearAllMocks();
});

it.each(['center', 'bottom'] as const)('uses theme material without changing %s dismissal or content', (presentation) => {
  const close = jest.fn();
  const screen = render(<GlassModal surface="theme" visible presentation={presentation} onClose={close}><View testID="sheet-content" /></GlassModal>);
  // Drawers take web's liquid glass in the system theme; cards keep the theme material.
  expect(screen.UNSAFE_getByType((presentation === 'bottom' ? 'SheetGlass' : 'MessageSurface') as any)).toBeTruthy();
  expect(screen.getByTestId('sheet-content')).toBeTruthy();
  fireEvent(screen.UNSAFE_getByType('Modal' as any), 'requestClose');
  expect(close).toHaveBeenCalledTimes(1);
});

it.each(['ios', 'android'])('blurs the page behind a drawer on %s and still dismisses on a tap', (os) => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = os;
  mockBackdropBlur = os as 'ios' | 'android';
  try {
    const close = jest.fn();
    const screen = render(<GlassModal visible presentation="bottom" onClose={close}><View /></GlassModal>);
    const backdrop = screen.UNSAFE_getByType('SheetBackdrop' as any);
    expect(backdrop.props.backdrop.blur).toBe(os);
    // One blur per sheet: the panel's glass leans on the backdrop's.
    expect(screen.UNSAFE_getByType('SheetGlass' as any).props.backdropBlurred).toBe(true);
    fireEvent.press(backdrop.parent!);
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    platform.OS = 'ios';
    mockBackdropBlur = 'ios';
  }
});

// Android had nothing behind the card at all: "Discard post?" lay on the
// composer like another part of it.
it.each(['ios', 'android'])('dims the page behind a centered card without blurring it on %s', (os) => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = os;
  try {
    const close = jest.fn();
    const screen = render(<GlassModal visible presentation="center" onClose={close}><View /></GlassModal>);
    const backdrop = screen.UNSAFE_getByType('SheetBackdrop' as any);
    expect(backdrop.props.backdrop.blur).toBeNull();
    fireEvent.press(backdrop.parent!);
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    platform.OS = 'ios';
  }
});

it('does not dismiss a locked drawer from the backdrop', () => {
  const close = jest.fn();
  const screen = render(<GlassModal visible presentation="bottom" dismissible={false} onClose={close}><View /></GlassModal>);
  fireEvent.press(screen.UNSAFE_getByType('SheetBackdrop' as any).parent!);
  expect(close).not.toHaveBeenCalled();
});

it('takes one step back inside a drawer with steps, and closes it from its first step', () => {
  const onClose = jest.fn();
  const onBack = jest.fn();
  const { UNSAFE_getByType, rerender } = render(<GlassModal visible onClose={onClose} onBack={onBack} presentation="bottom"><View /></GlassModal>);
  UNSAFE_getByType('Modal' as never).props.onRequestClose();
  expect(UNSAFE_getByType('SwipeBackBoundary' as never).props.onBack).toBe(onBack);
  expect(onBack).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  rerender(<GlassModal visible onClose={onClose} onBack={onBack} dismissible={false} presentation="bottom"><View /></GlassModal>);
  UNSAFE_getByType('Modal' as never).props.onRequestClose();
  expect(onBack).toHaveBeenCalledTimes(1);
  rerender(<GlassModal visible onClose={onClose} presentation="bottom"><View /></GlassModal>);
  UNSAFE_getByType('Modal' as never).props.onRequestClose();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('uses theme material by default and permits deliberate solid panels', () => {
  const screen = render(<GlassModal visible onClose={jest.fn()}><View /></GlassModal>);
  expect(screen.UNSAFE_getByType('MessageSurface' as any)).toBeTruthy();
  screen.rerender(<GlassModal visible surface="solid" onClose={jest.fn()}><View /></GlassModal>);
  expect(screen.UNSAFE_queryByType('MessageSurface' as any)).toBeNull();
});

it('tracks the first movement on any row of a scrollable drawer and closes on a flick', () => {
  const close = jest.fn();
  const screen = render(<GlassModal visible presentation="bottom" scrollable onClose={close}><View /></GlassModal>);
  expect(screen.UNSAFE_getByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
  const { pan, offset, begin, move, end } = panel(screen);
  expect(pan.hitSlop).toBeUndefined();
  expect(pan.failOffsetX).toEqual([-14, 14]);
  // A tap on the X that slips a few points stays a tap.
  expect(pan.activeOffsetY).toBe(8);
  expect(pan.failOffsetY).toBe(-5);
  expect(pan.maxPointers).toBe(1);
  begin();
  move(6);
  expect(offset.value).toBe(6);
  move(28);
  end(800);
  expect(close).toHaveBeenCalledTimes(1);
});

it('gives independent scroll views a full-width header without a touch-blocking overlay', () => {
  const screen = render(<GlassModal visible presentation="bottom" onClose={jest.fn()}><View /></GlassModal>);
  expect(screen.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
  expect(panel(screen).pan.hitSlop).toEqual({ top: 0, height: 64 });
});

it('keeps centered and locked modals out of the drag path', () => {
  const screen = render(<GlassModal visible scrollable onClose={jest.fn()}><View /></GlassModal>);
  expect(screen.UNSAFE_queryAllByType('GestureDetector' as any)).toHaveLength(0);
  screen.rerender(<GlassModal visible presentation="bottom" dismissible={false} onClose={jest.fn()}><View /></GlassModal>);
  expect(panel(screen).pan.enabled).toBe(false);
});

it('returns to rest on short, reversed and cancelled pulls', () => {
  const close = jest.fn();
  const screen = render(<GlassModal visible presentation="bottom" scrollable onClose={close}><View /></GlassModal>);
  const { offset, begin, move, end } = panel(screen);
  for (const [dy, v, ok] of [[14, 1000, true], [130, -800, true], [140, 900, false]] as const) {
    begin();
    move(dy);
    end(v, ok);
    expect(offset.value).toBe(0);
  }
  expect(close).not.toHaveBeenCalled();
});

// The modal window starts at the top of the screen and the keyboard view's layout
// y already includes the foreground's top inset. An offset counts the status bar
// twice and leaves a dimmed strip between every input sheet and the keys.
it.each(['ios', 'android'])('lifts sheets flush onto the keyboard on %s', (os) => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = os;
  try {
    for (const presentation of ['bottom', 'center'] as const) {
      const screen = render(<GlassModal visible presentation={presentation} onClose={jest.fn()}><View /></GlassModal>);
      // Android lifts by the keyboard event itself (see androidLift).
      const avoiders = screen.UNSAFE_queryAllByType('KeyboardAvoidingView' as any);
      expect(avoiders).toHaveLength(os === 'ios' ? 1 : 0);
      for (const avoider of avoiders) {
        expect(avoider.props.keyboardVerticalOffset ?? 0).toBe(0);
        expect(avoider.props.behavior).toBe('padding');
        expect(avoider.props.enabled).toBe(true);
      }
      screen.unmount();
    }
  } finally {
    platform.OS = 'ios';
  }
});

// KeyboardAvoidingView's "height" mode took Android's keyboardDidHide as a
// change and parked every sheet the status and navigation bars above the
// bottom once the keyboard closed; on some phones it bounced between the two.
// The lift is now the keyboard's own height, and nothing once it is down.
it('lifts by the keyboard event on android and drops back to the bottom when it closes', () => {
  const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(((run: () => void) => { run(); return 1; }) as any);
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = 'android';
  const { act } = jest.requireActual('@testing-library/react-native');
  const padOf = (screen: ReturnType<typeof render>, justify: string) => {
    const space = screen.UNSAFE_getAllByType('AnimatedView' as any)
      .map((node) => [node.props.style].flat(Infinity))
      .find((styles) => styles.some((s: any) => s?.justifyContent === justify))!;
    return space.reduce((pad: number | undefined, s: any) => (s && s.paddingBottom !== undefined ? s.paddingBottom : pad), undefined);
  };
  try {
    for (const [presentation, lifted, justify] of [['bottom', 300 + 34, 'flex-end'], ['center', 300, 'center']] as const) {
      const screen = render(<GlassModal visible presentation={presentation} onClose={jest.fn()}><View /></GlassModal>);
      expect(padOf(screen, justify)).toBe(0);
      act(() => mockKeyboardListeners.keyboardDidShow({ endCoordinates: { height: 300, screenY: 500 } }));
      screen.rerender(<GlassModal visible presentation={presentation} onClose={jest.fn()}><View /></GlassModal>);
      expect(padOf(screen, justify)).toBe(lifted);
      act(() => mockKeyboardListeners.keyboardDidHide({ endCoordinates: { height: 0, screenY: 760 } }));
      expect(padOf(screen, justify)).toBe(0);
      screen.unmount();
    }
  } finally {
    raf.mockRestore();
    platform.OS = 'ios';
  }
});

// The keyboard used to slide away from a hole with the page showing through,
// and the drawer's own bottom inset came and went in one step.
it('carries the drawer on under itself, as far as the keys reach, before a keyboard lifts it on android', () => {
  const frames: (() => void)[] = [];
  const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(((run: () => void) => frames.push(run)) as any);
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = 'android';
  const { act } = jest.requireActual('@testing-library/react-native');
  const boxes = (screen: ReturnType<typeof render>) => screen.UNSAFE_getAllByType('AnimatedView' as any)
    .map((node) => Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)));
  try {
    const screen = render(<GlassModal visible presentation="bottom" onClose={jest.fn()}><View /></GlassModal>);
    const under = () => boxes(screen).filter((style) => style.bottom === -(300 + 34));
    const inset = () => boxes(screen).find((style) => style.maxHeight !== undefined)!.paddingBottom;
    expect(under()).toHaveLength(0);
    expect(inset()).toBe(34);
    act(() => mockKeyboardListeners.keyboardDidShow({ endCoordinates: { height: 300, screenY: 500 } }));
    // Drawn first, lifted a frame later.
    expect(under()).toHaveLength(1);
    expect(inset()).toBe(34);
    act(() => { frames.splice(0).forEach((run) => run()); screen.rerender(<GlassModal visible presentation="bottom" onClose={jest.fn()}><View /></GlassModal>); });
    expect(inset()).toBe(0);
    act(() => mockKeyboardListeners.keyboardDidHide({ endCoordinates: { height: 0, screenY: 760 } }));
    expect(under()).toHaveLength(1);
    expect(inset()).toBe(34);
    screen.unmount();
  } finally {
    raf.mockRestore();
    platform.OS = 'ios';
  }
});

it.each([false, true])('only hands an ongoing scroll to opted-in drawers, handoff=%s', (handoff) => {
  const close = jest.fn();
  const screen = render(<GlassModal visible presentation="bottom" scrollable dragFromContent={handoff} onClose={close}><View /></GlassModal>);
  const { offset, begin, move, end } = panel(screen);
  mockScroll.value = 200;
  begin();
  move(60);
  expect(offset.value).toBe(0);
  mockScroll.value = 0;
  move(100);
  expect(offset.value).toBe(0);
  move(150);
  expect(offset.value).toBe(handoff ? 50 : 0);
  end();
  expect(close).not.toHaveBeenCalled();
  begin();
  move(105);
  end();
  expect(close).toHaveBeenCalledTimes(1);
});

it('draws that part as soon as a field takes focus, so the drawer leaves with the keyboard', () => {
  const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation((() => 1) as any);
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = 'android';
  const { act } = jest.requireActual('@testing-library/react-native');
  try {
    const sheet = <GlassModal visible presentation="bottom" onClose={jest.fn()}><View /></GlassModal>;
    const screen = render(sheet);
    const inset = () => screen.UNSAFE_getAllByType('AnimatedView' as any)
      .map((node) => Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)))
      .find((style) => style.maxHeight !== undefined)!.paddingBottom;
    const front = screen.UNSAFE_getAllByType('View' as any).find((node) => node.props.onFocus)!;
    act(() => front.props.onFocus());
    act(() => mockKeyboardListeners.keyboardDidShow({ endCoordinates: { height: 300, screenY: 500 } }));
    screen.rerender(sheet);
    // No frame has run: the event itself lifted it.
    expect(inset()).toBe(0);
    screen.unmount();
  } finally {
    raf.mockRestore();
    platform.OS = 'ios';
  }
});

it('pulls the drawer by its pinned header while the list under it is scrolled', () => {
  const close = jest.fn();
  const screen = render(
    <GlassModal visible presentation="bottom" scrollable dragFromContent surface="glass" header={<View testID="grip" />} onClose={close}><View testID="rows" /></GlassModal>,
  );
  const list = screen.UNSAFE_getByType(ScrollView);
  expect(list.findAllByProps({ testID: 'rows' }).length).toBeGreaterThan(0);
  expect(list.findAllByProps({ testID: 'grip' })).toHaveLength(0);
  expect(screen.UNSAFE_getByType('HoldMenuGlass' as any)).toBeTruthy();
  fireEvent(screen.getByTestId('grip').parent!, 'layout', { nativeEvent: { layout: { height: 28 } } });
  const { pan, offset, move, end } = panel(screen);
  mockScroll.value = 200;
  pan.onBegin({ absoluteY: 300, y: 10 });
  pan.onStart();
  move(60);
  expect(offset.value).toBe(60);
  move(90);
  end();
  expect(close).toHaveBeenCalledTimes(1);
});

it('slides an Android drawer in and keeps it up until it has slid away', () => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = 'android';
  try {
    const screen = render(<GlassModal visible presentation="bottom" onClose={jest.fn()}><View /></GlassModal>);
    const modal = () => screen.UNSAFE_getByType('Modal' as any);
    expect(modal().props.animationType).toBe('none');
    screen.rerender(<GlassModal visible={false} presentation="bottom" onClose={jest.fn()}><View /></GlassModal>);
    // Still up while it slides down...
    expect(modal().props.visible).toBe(true);
    const { act } = jest.requireActual('@testing-library/react-native');
    act(() => mockFinish?.(true));
    // ...and gone once it has.
    expect(modal().props.visible).toBe(false);
    // Cards keep the window fade.
    const card = render(<GlassModal visible onClose={jest.fn()}><View /></GlassModal>);
    expect(card.UNSAFE_getByType('Modal' as any).props.animationType).toBe('fade');
  } finally {
    platform.OS = 'ios';
  }
});

it('tells an Android drawer to focus its field once it is on its way up, never before', () => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = 'android';
  const frames: Array<() => void> = [];
  const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation(((run: () => void) => frames.push(run)) as any);
  const { act } = jest.requireActual('@testing-library/react-native');
  const tick = () => act(() => { frames.splice(0).forEach((run) => run()); });
  try {
    const onRise = jest.fn();
    const screen = render(<GlassModal visible presentation="bottom" onClose={jest.fn()} onRise={onRise}><View /></GlassModal>);
    tick(); tick(); tick();
    expect(onRise).not.toHaveBeenCalled();
    const panel = screen.UNSAFE_getAllByType('AnimatedView' as any).find((node: any) => node.props.onLayout);
    act(() => panel!.props.onLayout({ nativeEvent: { layout: { height: 600 } } }));
    expect(onRise).not.toHaveBeenCalled();
    tick(); tick();
    expect(onRise).toHaveBeenCalledTimes(1);
  } finally {
    raf.mockRestore();
    platform.OS = 'ios';
  }
});

it('draws nothing until it is first opened, then stays mounted through its close', () => {
  const screen = render(<GlassModal visible={false} onClose={jest.fn()}><View testID="sheet-content" /></GlassModal>);
  expect(screen.UNSAFE_queryByType('Modal' as any)).toBeNull();
  expect(screen.queryByTestId('sheet-content')).toBeNull();

  screen.rerender(<GlassModal visible onClose={jest.fn()}><View testID="sheet-content" /></GlassModal>);
  expect(screen.UNSAFE_getByType('Modal' as any).props.visible).toBe(true);
  expect(screen.getByTestId('sheet-content')).toBeTruthy();

  screen.rerender(<GlassModal visible={false} onClose={jest.fn()}><View testID="sheet-content" /></GlassModal>);
  expect(screen.UNSAFE_getByType('Modal' as any).props.visible).toBe(false);
});

it.each(['ios', 'android'])('sends a pulled drawer off by itself on %s, and never back up while it leaves', (os) => {
  const platform = jest.requireMock('react-native').Platform;
  platform.OS = os;
  try {
    const { act } = jest.requireActual('@testing-library/react-native');
    const sheet = (visible: boolean, onClose = jest.fn()) => <GlassModal visible={visible} presentation="bottom" scrollable onClose={onClose}><View /></GlassModal>;
    const close = jest.fn();
    const screen = render(sheet(true, close));
    const box = screen.UNSAFE_getByType(DraggableSheet);
    act(() => box.props.onLayout({ nativeEvent: { layout: { height: 600 } } }));
    const { offset, begin, move, end } = panel(screen);
    begin();
    move(120);
    end();
    // On its way before the screen behind has answered.
    expect(offset.value).toBe(600);
    expect(close).toHaveBeenCalledTimes(1);
    screen.rerender(sheet(false));
    expect(offset.value).toBe(600);
    act(() => mockFinish?.(true));
    screen.rerender(sheet(true));
    if (os === 'ios') expect(offset.value).toBe(0);
    screen.unmount();
  } finally {
    platform.OS = 'ios';
  }
});

it('brings a pulled drawer back when the screen keeps it open', () => {
  jest.useFakeTimers();
  try {
    const screen = render(<GlassModal visible presentation="bottom" scrollable onClose={jest.fn()}><View /></GlassModal>);
    screen.UNSAFE_getByType(DraggableSheet).props.onLayout({ nativeEvent: { layout: { height: 600 } } });
    const { offset, begin, move, end } = panel(screen);
    begin();
    move(120);
    end();
    expect(offset.value).toBe(600);
    jest.advanceTimersByTime(60);
    expect(offset.value).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
