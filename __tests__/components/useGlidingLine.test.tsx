import { act, renderHook } from "@testing-library/react-native";

const mockStart = jest.fn();
const mockTiming = jest.fn((_value: unknown, _config: unknown) => ({ start: mockStart }));
jest.mock("react-native", () => {
  class Value {
    value: number;
    listeners: Map<string, (state: { value: number }) => void>;
    constructor(value: number) { this.value = value; this.listeners = new Map(); }
    setValue(value: number) { this.value = value; this.listeners.forEach((fn) => fn({ value })); }
    stopAnimation() {}
    addListener(fn: (state: { value: number }) => void) { this.listeners.set("1", fn); return "1"; }
    removeListener(id: string) { this.listeners.delete(id); }
  }
  return { Animated: { Value, timing: (value: unknown, config: unknown) => mockTiming(value, config) }, Easing: { linear: "linear" } };
});

import { Animated } from "react-native";
import { useGlidingLine } from "../../components/Shorts/useGlidingLine";

describe("useGlidingLine", () => {
  beforeEach(() => jest.clearAllMocks());
  const setup = () => {
    const clock = new Animated.Value(0);
    const held = { current: false };
    const durationRef = { current: 10 };
    const { result, unmount } = renderHook(() => useGlidingLine(clock, durationRef, held));
    return { clock, held, unmount, line: result.current as unknown as { value: number } };
  };

  it("glides between two ticks of the clock", () => {
    const { clock, line } = setup();
    act(() => clock.setValue(0.025));
    expect(mockTiming).toHaveBeenCalledWith(line, expect.objectContaining({ toValue: 0.025, useNativeDriver: true }));
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it("lands at once on a jump, a loop and a drag", () => {
    const { clock, held, line } = setup();
    act(() => clock.setValue(0.6));
    expect(line.value).toBe(0.6);
    act(() => clock.setValue(0));
    expect(line.value).toBe(0);
    held.current = true;
    act(() => clock.setValue(0.01));
    expect(line.value).toBe(0.01);
    expect(mockTiming).not.toHaveBeenCalled();
  });
});
