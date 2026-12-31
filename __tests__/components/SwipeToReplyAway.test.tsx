import React from "react";
import { render } from "@testing-library/react-native";
import SwipeToReply from "../../components/Chat/SwipeToReply";

const mockPan: Record<string, any> = {};
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Platform: { OS: "ios" }, StyleSheet: { flatten: (s: unknown) => s } }));
jest.mock("react-native-reanimated", () => {
  const React = jest.requireActual("react");
  return {
    __esModule: true, default: { View: "Animated.View" },
    useSharedValue: (value: number) => React.useRef({ value }).current,
    useAnimatedStyle: () => ({}), runOnJS: (fn: unknown) => fn, withSpring: (to: number) => to, withTiming: (to: number) => to,
  };
});
jest.mock("react-native-gesture-handler", () => {
  const pan: any = new Proxy({}, { get: (_t, name: string) => (value: unknown) => { mockPan[name] = value; return pan; } });
  return { GestureDetector: ({ children }: any) => children, Gesture: { Pan: () => pan } };
});
jest.mock("../../components/Chat/SwipeReplyArrows", () => "SwipeReplyArrows");
jest.mock("../../libs/haptics", () => ({ haptic: { select: jest.fn() } }));

const onReply = jest.fn();
const onAway = jest.fn();
const pull = { value: 0 } as any;
function swipe(translationX: number) {
  mockPan.onUpdate({ translationX });
  const pulled = pull.value;
  mockPan.onEnd({ translationX, velocityX: 0 }, true);
  mockPan.onFinalize({ translationX }, true);
  return pulled;
}
beforeEach(() => { jest.clearAllMocks(); pull.value = 0; });

it("replies on a short swipe, and a long one takes the chat away instead", () => {
  render(<SwipeToReply payload="line" onReply={onReply} away={{ pull, onAway }}>{null}</SwipeToReply>);
  expect(swipe(-75)).toBe(0);
  expect(onReply).toHaveBeenCalledWith("line");
  expect(onAway).not.toHaveBeenCalled();
  expect(swipe(-170)).toBe(-90);
  expect(onAway).toHaveBeenCalledTimes(1);
  expect(onReply).toHaveBeenCalledTimes(1);
  expect(pull.value).toBeLessThan(-400);
  // Pulled a little and let go: the chat comes back.
  swipe(-120);
  expect(pull.value).toBe(0);
  expect(onReply).toHaveBeenCalledTimes(2);
});

it("still replies however long the swipe is in a chat that stays", () => {
  render(<SwipeToReply payload="line" onReply={onReply}>{null}</SwipeToReply>);
  swipe(-170);
  expect(onReply).toHaveBeenCalledTimes(1);
});
