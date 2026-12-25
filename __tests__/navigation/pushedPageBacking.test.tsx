import React from 'react';
import { act, create } from 'react-test-renderer';

jest.mock('react-native', () => {
  class Value {
    get: () => number;
    constructor(v: number | (() => number)) { this.get = typeof v === 'function' ? v : () => v; }
    setValue(v: number) { this.get = () => v; }
    __getValue() { return this.get(); }
    interpolate({ inputRange, outputRange, extrapolate }: any) {
      return new Value(() => {
        const at = (this.get() - inputRange[0]) / (inputRange[1] - inputRange[0]);
        const held = extrapolate === 'clamp' ? Math.max(0, Math.min(1, at)) : at;
        return outputRange[0] + held * (outputRange[1] - outputRange[0]);
      });
    }
  }
  return {
    View: 'View',
    Easing: { out: (f: any) => f, quad: () => 0 },
    StyleSheet: { create: (s: any) => s, absoluteFill: {}, flatten: (s: any) => Object.assign({}, ...[s].flat()) },
    Animated: {
      Value, View: 'AnimatedView',
      add: (a: Value, b: Value) => new Value(() => a.get() + b.get()),
      multiply: (a: Value, b: Value) => new Value(() => a.get() * b.get()),
      timing: (v: Value, { toValue }: any) => ({ start: () => v.setValue(toValue), stop: () => {} }),
    },
  };
});
const { Animated, StyleSheet } = require('react-native');
const mockClosing = new Animated.Value(0);
const mockGoing = new Animated.Value(0);
const mockProgress = new Animated.Value(0);
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-screens', () => ({ useTransitionProgress: () => ({ closing: mockClosing, goingForward: mockGoing, progress: mockProgress }) }));
let mockTheme: any = { skin: { page: '#0A0714' }, isLight: false, pageColors: { background: '#0A0714' } };
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockTheme }));

const PushedPageBacking = require('../../navigation/PushedPageBacking').default;

const opacityOf = (tree: ReturnType<typeof create>) => {
  const backing = tree.root.findAll((n) => n.props.testID === 'pushed-page-backing')[0];
  const value = (StyleSheet.flatten(backing.props.style) as any).opacity;
  return typeof value === 'number' ? value : value.__getValue();
};
const stack = () => {
  let end: ((e: any) => void) | undefined;
  return { navigation: { addListener: (_: string, cb: (e: any) => void) => { end = cb; return () => {}; } }, finish: () => end?.({ data: { closing: false } }) };
};

beforeEach(() => {
  jest.useFakeTimers();
  mockTheme = { skin: { page: '#0A0714' }, isLight: false, pageColors: { background: '#0A0714' } };
  mockClosing.setValue(0); mockGoing.setValue(0);
});
afterEach(() => jest.useRealTimers());

it('is solid while arriving, clear once arrived, and solid again while leaving', () => {
  const nav = stack();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<PushedPageBacking navigation={nav.navigation} first={false}><></></PushedPageBacking>); });
  expect(opacityOf(tree)).toBe(1);
  act(() => { mockGoing.setValue(1); nav.finish(); jest.advanceTimersByTime(400); });
  expect(opacityOf(tree)).toBe(0);
  // Covered by another page: nothing changes.
  act(() => mockClosing.setValue(1));
  expect(opacityOf(tree)).toBe(0);
  // Back: this page leaves.
  act(() => mockGoing.setValue(0));
  expect(opacityOf(tree)).toBe(1);
  act(() => tree.unmount());
});

it('clears even when the end of the transition is never reported', () => {
  const nav = stack();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<PushedPageBacking navigation={nav.navigation} first={false}><></></PushedPageBacking>); });
  act(() => jest.advanceTimersByTime(1500));
  expect(opacityOf(tree)).toBe(0);
  act(() => tree.unmount());
});

it('draws nothing on the first page or on a theme without a wallpaper', () => {
  const nav = stack();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<PushedPageBacking navigation={nav.navigation} first><></></PushedPageBacking>); });
  expect(opacityOf(tree)).toBe(0);
  act(() => tree.unmount());
  mockTheme = { skin: null, isLight: false, pageColors: { background: '#010305' } };
  act(() => { tree = create(<PushedPageBacking navigation={nav.navigation} first={false}><></></PushedPageBacking>); });
  expect(opacityOf(tree)).toBe(0);
  act(() => tree.unmount());
});
