import React from "react";
import { act, render, screen } from "@testing-library/react-native";
import { DrawnVideoView, LIVE_HANDOVER_MS } from "../../components/common/DrawnVideoView";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Platform: { OS: "android" }, View: "View", Text: "Text", StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock("expo-video", () => ({
  VideoView: jest.requireActual("react").forwardRef((props: object, _ref: unknown) => jest.requireActual("react").createElement("View", { testID: "clip", ...props })),
}));

const opacity = () => (screen.getByTestId("clip", { includeHiddenElements: true }).props.style as { opacity?: number }[])[1].opacity;
const firstFrame = () => act(() => { screen.getByTestId("clip", { includeHiddenElements: true }).props.onFirstFrameRender(); });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("keeps a clip out of sight until its picture has reached the view", () => {
  const told = jest.fn();
  render(<DrawnVideoView player={{} as never} onFirstFrameRender={told} />);
  firstFrame();
  expect(opacity()).toBeLessThan(0.1);
  expect(told).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(220); });
  expect(opacity()).toBe(1);
  expect(told).toHaveBeenCalledTimes(1);
});

it("gives a live stream longer, so its cover never turns into a black box", () => {
  render(<DrawnVideoView player={{} as never} handoverMs={LIVE_HANDOVER_MS} />);
  firstFrame();
  act(() => { jest.advanceTimersByTime(400); });
  expect(opacity()).toBeLessThan(0.1);
  act(() => { jest.advanceTimersByTime(400); });
  expect(opacity()).toBe(1);
});
