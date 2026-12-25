import { act, renderHook } from "@testing-library/react-native";

type Run = { from: number; to: number; at: number; ms: number };
const mockStarts: Run[] = [];
const mockValues: { value: number; run: Run | null; read: () => number }[] = [];
jest.mock("react-native", () => {
  class Value {
    value: number;
    run: any = null;
    listeners: any = new Map();
    constructor(value: number) { this.value = value; mockValues.push(this as any); }
    read() { return this.run ? this.run.from + (this.run.to - this.run.from) * Math.min(1, (Date.now() - this.run.at) / this.run.ms) : this.value; }
    setValue(value: number) { this.run = null; this.value = value; this.listeners.forEach((fn: any) => fn({ value })); }
    stopAnimation() { this.value = this.read(); this.run = null; }
    addListener(fn: (state: { value: number }) => void) { this.listeners.set("1", fn); return "1"; }
    removeListener(id: string) { this.listeners.delete(id); }
  }
  const timing = (value: any, config: any) => ({ start: () => {
    const run = { from: value.read(), to: config.toValue, at: Date.now(), ms: config.duration };
    value.run = run;
    mockStarts.push(run);
  } });
  return { Animated: { Value, timing }, Easing: { linear: "linear" } };
});

import { Animated } from "react-native";
import { useGlidingLine } from "../../components/Shorts/useGlidingLine";

const TOTAL = 15;
const QUIET = 420;
const setup = () => {
  const clock = new Animated.Value(0);
  const held = { current: false };
  const { result, unmount } = renderHook(() => useGlidingLine(clock, { current: TOTAL }, held));
  return { clock, held, unmount, line: result.current as unknown as { read: () => number } };
};

describe("useGlidingLine", () => {
  beforeEach(() => { jest.useFakeTimers(); mockStarts.length = 0; });
  afterEach(() => jest.useRealTimers());

  it.each([1, 2])("flows evenly at %sx, though the ticks land early and late", (rate) => {
    const { clock, line, unmount } = setup();
    let video = 0;
    const late = [0, 40, -30, 20, -45, 10];
    const speeds: number[] = [];
    let before = 0;
    for (let i = 0; i < 24; i++) {
      const ms = 250 + late[i % 6];
      for (let t = 0; t < ms; t += 10) {
        jest.advanceTimersByTime(10);
        video += (10 / 1000) * rate;
        const now = line.read() * TOTAL;
        speeds.push((now - before) * 100);
        before = now;
      }
      act(() => clock.setValue(video / TOTAL));
    }
    expect(Math.abs(line.read() * TOTAL - video)).toBeLessThan(0.25);
    const settled = speeds.slice(150);
    // Never stops, never runs backwards, and keeps close to the video's own speed.
    expect(Math.min(...settled)).toBeGreaterThan(rate * 0.6);
    expect(Math.max(...settled)).toBeLessThan(rate * 1.4);
    // A handful of native starts, not one for every tick.
    expect(mockStarts.length).toBeLessThan(rate === 1 ? 5 : 16);
    unmount();
  });

  it("rests when the video pauses", () => {
    const { clock, line, unmount } = setup();
    for (let i = 1; i <= 4; i++) { jest.advanceTimersByTime(250); act(() => clock.setValue((i * 0.25) / TOTAL)); }
    jest.advanceTimersByTime(500);
    const rested = line.read();
    jest.advanceTimersByTime(5000);
    expect(line.read()).toBe(rested);
    expect(rested * TOTAL).toBeLessThan(1.5);
    unmount();
  });

  it("keeps flowing when a slow phone repeats a tick or sends one slightly behind", () => {
    const { clock, line, unmount } = setup();
    let before = 0;
    for (let i = 1; i <= 24; i++) {
      jest.advanceTimersByTime(250);
      act(() => clock.setValue((i * 0.25) / TOTAL));
      if (i % 3 === 0) act(() => clock.setValue((i * 0.25) / TOTAL));
      if (i % 5 === 0) act(() => clock.setValue((i * 0.25 - 0.1) / TOTAL));
      expect(line.read()).toBeGreaterThanOrEqual(before);
      before = line.read();
    }
    expect(Math.abs(before * TOTAL - 6)).toBeLessThan(0.25);
    expect(mockStarts.length).toBeLessThan(5);
    unmount();
  });

  it("never slides back while a video stutters into life", () => {
    const { clock, line, unmount } = setup();
    let before = 0;
    // Starts, stalls while it loads (the same moment over and over, once a touch behind), then plays.
    const ticks = [0.05, 0.2, 0.2, 0.2, 0.2, 0.15, 0.2, 0.25, 0.3, 0.55, 0.8, 1.05, 1.3, 1.55, 1.8, 2.05];
    for (const at of ticks) {
      for (let t = 0; t < 250; t += 10) {
        jest.advanceTimersByTime(10);
        expect(line.read()).toBeGreaterThanOrEqual(before);
        before = line.read();
      }
      act(() => clock.setValue(at / TOTAL));
      expect(line.read()).toBeGreaterThanOrEqual(before);
      before = line.read();
    }
    expect(Math.abs(before * TOTAL - 2.05)).toBeLessThan(0.3);
    unmount();
  });

  it("does not stop when the app was busy and the ticks are only late", () => {
    const { clock, line, unmount } = setup();
    for (let i = 1; i <= 12; i++) { jest.advanceTimersByTime(250); act(() => clock.setValue((i * 0.25) / TOTAL)); }
    const starts = mockStarts.length;
    // The app is stuck for 0.7 s: the pause check and the tick are both overdue when it comes back.
    jest.setSystemTime(Date.now() + 700);
    jest.advanceTimersByTime(QUIET);
    act(() => clock.setValue(4.12 / TOTAL));
    expect(mockStarts.length).toBe(starts);
    expect(Math.abs(line.read() * TOTAL - 4.12)).toBeLessThan(0.3);
    unmount();
  });

  it("lands at once on a jump, a loop and a drag", () => {
    const { clock, held, line, unmount } = setup();
    act(() => clock.setValue(0.6));
    expect(line.read()).toBe(0.6);
    act(() => clock.setValue(0));
    expect(line.read()).toBe(0);
    held.current = true;
    act(() => clock.setValue(0.01));
    expect(line.read()).toBe(0.01);
    expect(mockStarts).toHaveLength(0);
    unmount();
  });
});
