import { act, renderHook } from "@testing-library/react-native";
import { __resetLaunchMotionForTests, markLaunchMotionStarted, useAfterLaunch } from "../../libs/bootReveal";

describe("parts that wait for the launch", () => {
  beforeEach(() => { jest.useFakeTimers(); __resetLaunchMotionForTests(); });
  afterEach(() => { jest.useRealTimers(); __resetLaunchMotionForTests(); });

  it("come only once the first screen has been in view for a moment", () => {
    const { result } = renderHook(() => useAfterLaunch(500));
    act(() => { jest.advanceTimersByTime(5000); });
    expect(result.current).toBe(false);
    act(() => { markLaunchMotionStarted(); });
    act(() => { jest.advanceTimersByTime(499); });
    expect(result.current).toBe(false);
    act(() => { jest.advanceTimersByTime(1); });
    expect(result.current).toBe(true);
  });

  it("are there at once on a screen opened later", () => {
    markLaunchMotionStarted();
    jest.advanceTimersByTime(600);
    const { result } = renderHook(() => useAfterLaunch(500));
    expect(result.current).toBe(true);
  });

  it("wait only for what is left when mounted half way", () => {
    markLaunchMotionStarted();
    jest.advanceTimersByTime(300);
    const { result } = renderHook(() => useAfterLaunch(500));
    expect(result.current).toBe(false);
    act(() => { jest.advanceTimersByTime(200); });
    expect(result.current).toBe(true);
  });
});
