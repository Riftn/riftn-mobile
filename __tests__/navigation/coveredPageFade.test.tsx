import React from 'react';
import { act, create } from 'react-test-renderer';

let mockOS = 'ios';
let mockSkin: { page: string } | null = { page: '#0A0714' };
// The values that follow another one, a frame behind it.
const mockFollowers = new Map<any, any>();
const nextFrame = () => mockFollowers.forEach((lead, value) => value.setValue(lead.get()));
jest.mock('react-native', () => {
  class Value {
    get: () => number;
    constructor(v: number | (() => number)) { this.get = typeof v === 'function' ? v : () => v; }
    setValue(v: number) { this.get = () => v; }
    stopAnimation() { mockFollowers.delete(this); }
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
    View: 'View', Text: 'Text', Platform: { get OS() { return mockOS; } },
    Easing: { out: (f: any) => f, quad: () => 0 },
    StyleSheet: { create: (s: any) => s, absoluteFill: {}, flatten: (s: any) => Object.assign({}, ...[s].flat()) },
    Animated: {
      Value, View: 'AnimatedView',
      add: (a: Value, b: Value) => new Value(() => a.get() + b.get()),
      multiply: (a: Value, b: Value) => new Value(() => a.get() * b.get()),
      subtract: (a: number, b: Value) => new Value(() => a - b.get()),
      timing: (v: Value, { toValue }: any) => ({
        start: () => { if (toValue instanceof Value) mockFollowers.set(v, toValue); else v.setValue(toValue); },
        stop: () => {},
      }),
    },
  };
});
const { Animated, StyleSheet, Text } = require('react-native');
const mockValues = { progress: new Animated.Value(0), closing: new Animated.Value(0), goingForward: new Animated.Value(0) };
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-screens', () => ({ useTransitionProgress: () => mockValues }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ skin: mockSkin }) }));

const CoveredPageFade = require('../../navigation/CoveredPageFade').default;

type Listener = (e: { data?: { closing?: boolean } }) => void;

function mount() {
  const listeners: Record<string, Listener[]> = {};
  const navigation = {
    addListener: (type: string, cb: Listener) => { (listeners[type] ??= []).push(cb); return () => {}; },
  };
  let tree: any;
  act(() => { tree = create(<CoveredPageFade navigation={navigation as any}><Text>Page</Text></CoveredPageFade>); });
  const send = (type: string, closing?: boolean) => act(() => listeners[type]?.forEach((cb) => cb({ data: { closing } })));
  const opacity = () => StyleSheet.flatten(tree.root.findByType('AnimatedView').props.style).opacity.__getValue();
  const cover = () => {
    send("transitionStart", true);
    act(() => { mockValues.closing.setValue(1); mockValues.goingForward.setValue(1); mockValues.progress.setValue(1); });
    send("blur");
  };
  return { send, opacity, cover, focus: () => send("focus") };
}

beforeEach(() => {
  jest.useFakeTimers();
  mockFollowers.clear();
  mockValues.closing.setValue(0); mockValues.goingForward.setValue(0); mockValues.progress.setValue(0);
});
afterEach(() => jest.useRealTimers());

it("shows the page again when Back finished without any progress reaching it", () => {
  const page = mount();
  page.cover();
  expect(page.opacity()).toBe(0);
  page.focus();
  page.send("transitionEnd", false);
  expect(page.opacity()).toBe(1);
});

it("shows it even when the end of the slide is never reported", () => {
  const page = mount();
  page.cover();
  page.focus();
  expect(page.opacity()).toBe(0);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(page.opacity()).toBe(1);
});

it("keeps a page that is still covered out of sight", () => {
  const page = mount();
  page.focus();
  page.cover();
  page.send("transitionEnd", true);
  act(() => { jest.advanceTimersByTime(1000); });
  expect(page.opacity()).toBe(0);
});

describe("on Android, where the pages lie on top of each other", () => {
  beforeAll(() => { mockOS = "android"; });
  afterAll(() => { mockOS = "ios"; });

  it("wakes up out of sight, so Back never shows it in full over the page still leaving", () => {
    const page = mount();
    page.send("transitionEnd", false);
    page.send("transitionStart", true);
    // Only the native side ever hears how the push went; React still has 1.
    page.send("blur");
    page.send("transitionEnd", true);
    expect(page.opacity()).toBe(0);
    act(() => mockValues.progress.setValue(1));
    expect(page.opacity()).toBe(1);
  });

  it("still waits for the leaving page when the stack calls the pop a push halfway", () => {
    const page = mount();
    page.send("transitionStart", true);
    page.send("transitionEnd", true);
    page.focus();
    act(() => { mockValues.goingForward.setValue(1); mockValues.progress.setValue(0.1); });
    expect(page.opacity()).toBe(0);
    act(() => mockValues.progress.setValue(1));
    expect(page.opacity()).toBe(1);
  });

  it("goes one frame behind the page coming in, so a stall never leaves neither of them", () => {
    const page = mount();
    page.send("transitionEnd", false);
    page.send("transitionStart", true);
    act(() => { mockValues.closing.setValue(1); mockValues.goingForward.setValue(1); mockValues.progress.setValue(0); });
    nextFrame();
    act(() => mockValues.progress.setValue(1));
    expect(page.opacity()).toBe(1);
    nextFrame();
    expect(page.opacity()).toBe(0);
  });

  it("follows again after the page was put to sleep under two others", () => {
    const page = mount();
    mockFollowers.clear();
    page.focus();
    page.send("transitionEnd", false);
    act(() => { mockValues.closing.setValue(1); mockValues.goingForward.setValue(1); mockValues.progress.setValue(1); });
    nextFrame();
    expect(page.opacity()).toBe(0);
  });

  it("never fades a page that is only just opening", () => {
    const page = mount();
    act(() => { mockValues.goingForward.setValue(1); mockValues.progress.setValue(0.1); });
    expect(page.opacity()).toBe(1);
  });

  it("is never left out of sight", () => {
    const page = mount();
    page.send("transitionStart", true);
    page.send("transitionEnd", true);
    page.focus();
    expect(page.opacity()).toBe(0);
    act(() => { jest.advanceTimersByTime(1500); });
    expect(page.opacity()).toBe(1);
  });

  it("comes back within a few drawn frames when the closed page went at once, with no slide", () => {
    const page = mount();
    page.send("transitionStart", true);
    page.send("transitionEnd", true);
    page.focus();
    act(() => { jest.advanceTimersByTime(130); });
    expect(page.opacity()).toBe(1);
    // The slide begins after all: the page stays, it does not go and come back.
    page.send("transitionStart", false);
    act(() => { mockValues.progress.setValue(0.1); });
    expect(page.opacity()).toBe(1);
    // The next push and Back fade as ever.
    page.send("transitionEnd", false);
    page.cover();
    page.send("transitionEnd", true);
    expect(page.opacity()).toBe(0);
  });

  it("waits for a slide that starts late, and never stands in full under the page still leaving", () => {
    // A phone too busy to begin the slide draws no frames either.
    const drawn = jest.spyOn(global, "requestAnimationFrame").mockReturnValue(0);
    const page = mount();
    page.send("transitionStart", true);
    page.send("transitionEnd", true);
    page.focus();
    act(() => { jest.advanceTimersByTime(700); });
    expect(page.opacity()).toBe(0);
    page.send("transitionStart", false);
    act(() => { jest.advanceTimersByTime(440); });
    expect(page.opacity()).toBe(0);
    // The end of this slide is never reported.
    act(() => { jest.advanceTimersByTime(500); });
    expect(page.opacity()).toBe(1);
    drawn.mockRestore();
  });
});
