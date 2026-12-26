import React from 'react';
import { act, create } from 'react-test-renderer';

jest.mock('react-native', () => ({
  StyleSheet: { create: (s: object) => s, flatten: (s: any) => Object.assign({}, ...[s].flat()), absoluteFill: {} },
}));
// A value that moves by itself, the way one on the UI thread does.
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual('react');
  const shared = (at: number) => {
    let now = at;
    return {
      get value() { return now; },
      set value(next: any) {
        if (typeof next === 'number') { now = next; return; }
        setTimeout(() => { now = next.to; next.done?.(true); }, next.duration + (next.delay ?? 0));
      },
    };
  };
  return {
    __esModule: true, default: { View: 'AnimatedView' }, Easing: { inOut: () => 0, quad: 0 },
    useSharedValue: (at: number) => { const ref = useRef(null); ref.current ??= shared(at); return ref.current; },
    useAnimatedStyle: (style: () => object) => ({ get opacity() { return (style() as { opacity: number }).opacity; } }),
    withTiming: (to: number, { duration }: { duration: number }, done?: (finished: boolean) => void) => ({ to, duration, done }),
    withDelay: (delay: number, next: object) => ({ ...next, delay }),
    runOnJS: (fn: () => void) => fn,
  };
});
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
let mockTheme: any;
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockTheme }));

const UnderShell = require('../../navigation/UnderShell').default;
const ShellCover = require('../../navigation/ShellCover').default;

function mount(covered: boolean) {
  let tree!: ReturnType<typeof create>;
  const at = (over: boolean, fading: boolean) => <UnderShell covered={over} fading={fading} duration={220}>page</UnderShell>;
  act(() => { tree = create(at(covered, false)); });
  return {
    opacity: () => tree.root.findByType('AnimatedView' as any).props.style[1].opacity,
    set: (over: boolean, fading: boolean) => act(() => { tree.update(at(over, fading)); }),
    done: () => act(() => tree.unmount()),
  };
}

beforeEach(() => { jest.useFakeTimers(); mockTheme = { skin: { page: '#0A0714' }, isLight: false }; });
afterEach(() => jest.useRealTimers());

it('keeps the page out of sight under a see-through shell, then brings it up as the shell goes', () => {
  const page = mount(true);
  expect(page.opacity()).toBe(0);
  page.set(true, true);
  act(() => { jest.advanceTimersByTime(220); });
  expect(page.opacity()).toBe(1);
  page.set(false, false);
  expect(page.opacity()).toBe(1);
  page.done();
});

it('finishes the rise when the shell goes before it is done', () => {
  const cut = mount(true);
  cut.set(true, true);
  act(() => { jest.advanceTimersByTime(100); });
  cut.set(false, false);
  act(() => { jest.advanceTimersByTime(120); });
  expect(cut.opacity()).toBe(1);
  // Nothing after that takes the page away again.
  cut.set(false, false);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(cut.opacity()).toBe(1);
  cut.done();
});

it('shows the page at once when the shell is dropped without a dissolve', () => {
  const dropped = mount(true);
  dropped.set(false, false);
  expect(dropped.opacity()).toBe(1);
  dropped.done();
});

it('hides the page again under the next shell', () => {
  const page = mount(true);
  page.set(true, true);
  act(() => { jest.advanceTimersByTime(220); });
  page.set(false, false);
  page.set(true, false);
  expect(page.opacity()).toBe(0);
  page.set(true, true);
  act(() => { jest.advanceTimersByTime(220); });
  expect(page.opacity()).toBe(1);
  page.done();
});

it('leaves the page in view with no shell over it, or behind a solid one', () => {
  const open = mount(false);
  expect(open.opacity()).toBe(1);
  open.done();
  mockTheme = { skin: null, isLight: false };
  const solid = mount(true);
  expect(solid.opacity()).toBe(1);
  solid.done();
});

it('dissolves the shell on the same clock', () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<ShellCover fading={false} duration={220}>shell</ShellCover>); });
  const opacity = () => tree.root.findByType('AnimatedView' as any).props.style[1].opacity;
  expect(opacity()).toBe(1);
  act(() => { tree.update(<ShellCover fading duration={220}>shell</ShellCover>); });
  act(() => { jest.advanceTimersByTime(220); });
  expect(opacity()).toBe(0);
  act(() => tree.unmount());
});

it('says it is gone only once it is out of sight, and gives a dropped one two frames', () => {
  const gone = jest.fn();
  let tree!: ReturnType<typeof create>;
  const at = (fading: boolean, dropped: boolean) => <ShellCover fading={fading} dropped={dropped} duration={220} onGone={gone}>shell</ShellCover>;
  const opacity = () => tree.root.findByType('AnimatedView' as any).props.style[1].opacity;
  act(() => { tree = create(at(false, false)); });
  act(() => { tree.update(at(true, false)); });
  act(() => { jest.advanceTimersByTime(219); });
  expect(gone).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(1); });
  expect(gone).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
  act(() => { tree = create(at(false, true)); });
  act(() => { jest.advanceTimersByTime(30); });
  expect(opacity()).toBe(1);
  act(() => { jest.advanceTimersByTime(10); });
  expect(opacity()).toBe(0);
  expect(gone).toHaveBeenCalledTimes(2);
  act(() => tree.unmount());
});
