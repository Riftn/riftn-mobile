import { Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

const mockPrevent = jest.fn();
const mockAllow = jest.fn(() => Promise.resolve());
jest.mock("../../libs/optionalNative", () => ({
  optionalNativePackage: () => ({ preventScreenCaptureAsync: () => mockPrevent(), allowScreenCaptureAsync: () => mockAllow() }),
}));

import { useSecureScreen } from "../../hooks/useSecureScreen";

const system = Platform.OS;
beforeEach(() => { jest.useFakeTimers(); mockPrevent.mockReset(); mockAllow.mockClear(); });
afterEach(() => { jest.useRealTimers(); (Platform as { OS: string }).OS = system; });

describe("a pop-up that shows a private key", () => {
  it("opens on Android only once screenshots are blocked", async () => {
    (Platform as { OS: string }).OS = "android";
    let done = () => {};
    mockPrevent.mockReturnValue(new Promise<void>((resolve) => { done = resolve; }));
    const { result } = renderHook(() => useSecureScreen(true, "key"));
    expect(result.current).toBe(false);
    await act(async () => { done(); });
    expect(result.current).toBe(true);
  });

  it("still opens when the phone never answers", () => {
    (Platform as { OS: string }).OS = "android";
    mockPrevent.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useSecureScreen(true, "key"));
    act(() => { jest.advanceTimersByTime(700); });
    expect(result.current).toBe(true);
  });

  it("opens at once on iPhone, which has no such block", () => {
    (Platform as { OS: string }).OS = "ios";
    const { result } = renderHook(() => useSecureScreen(true, "key"));
    expect(result.current).toBe(true);
    expect(mockPrevent).not.toHaveBeenCalled();
  });
});
