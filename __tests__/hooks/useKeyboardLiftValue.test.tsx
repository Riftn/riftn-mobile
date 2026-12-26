import { act, renderHook } from "@testing-library/react-native";

const mockListeners: Record<string, (event?: unknown) => void> = {};
jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Keyboard: {
    isVisible: () => false,
    addListener: (name: string, run: () => void) => { mockListeners[name] = run; return { remove: () => {} }; },
  },
}));
const mockKeys = { state: { value: 0 }, height: { value: 0 } };
const mockReactions: { read: () => unknown; react: (now: unknown, was: unknown) => void; was: unknown }[] = [];
jest.mock("react-native-reanimated", () => {
  const React = require("react");
  return {
    __esModule: true,
    KeyboardState: { UNKNOWN: 0, OPENING: 1, OPEN: 2, CLOSING: 3, CLOSED: 4 },
    Easing: { bezier: () => (value: number) => value },
    useAnimatedKeyboard: () => mockKeys,
    useSharedValue: (first: unknown) => React.useRef({ value: first }).current,
    useAnimatedReaction: (read: () => unknown, react: (now: unknown, was: unknown) => void) => {
      if (!mockReactions.length) mockReactions.push({ read, react, was: null });
    },
    // The live value, read whenever it is asked for.
    useDerivedValue: (read: () => unknown) => ({ get value() { return read(); } }),
    withTiming: (to: number) => to,
    // Still waiting: nothing has moved yet.
    withDelay: () => 1,
  };
});

const move = (state: number, height: number) => act(() => {
  mockKeys.height.value = height;
  mockKeys.state.value = state;
  mockReactions.forEach((entry) => { const was = entry.was; entry.was = entry.read(); entry.react(entry.was, was); });
});

describe("the bar's lift on Android", () => {
  beforeEach(() => {
    mockReactions.length = 0;
    mockKeys.state.value = 4;
    mockKeys.height.value = 0;
  });

  const lift = () => {
    const { useKeyboardLiftValue } = require("../../hooks/useKeyboardLiftValue");
    return renderHook(() => useKeyboardLiftValue(24) as { value: number }).result;
  };

  it("follows the keys from their first frame, less the bottom inset", () => {
    const value = lift();
    move(1, 124);
    expect(value.current.value).toBe(100);
  });

  it("lets go of an inset the phone left behind", () => {
    const value = lift();
    move(1, 324);
    move(2, 324);
    act(() => mockListeners.keyboardDidHide());
    expect(value.current.value).toBe(0);
  });

  it("stays down when keys of another window show", () => {
    const value = lift();
    move(1, 324);
    move(4, 324);
    expect(value.current.value).toBe(0);
    act(() => mockListeners.keyboardDidShow());
    expect(value.current.value).toBe(0);
  });

  it("leaves the bar to the keys while they slide away", () => {
    const value = lift();
    move(1, 324);
    move(3, 224);
    act(() => mockListeners.keyboardDidHide());
    expect(value.current.value).toBe(200);
  });
});
