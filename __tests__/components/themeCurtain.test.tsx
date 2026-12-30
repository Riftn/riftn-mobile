import React from "react";
import { act, create } from "react-test-renderer";
import ThemeCurtain, { isSwitchingTheme, switchBehindCurtain } from "../../components/ThemeCurtain";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("react-native", () => ({
  StyleSheet: { absoluteFill: {} },
  Animated: {
    View: "AnimatedView",
    Value: function Value() {},
    timing: (_v: unknown, o: { duration: number }) => ({ start: (done: () => void) => { setTimeout(done, o.duration); } }),
  },
}));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const up = (tree: ReturnType<typeof create>) => tree.root.findAllByProps({ testID: "theme-curtain" }).length > 0;

it("covers the screen, applies only the last pick, then lifts", async () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<ThemeCurtain />); });
  expect(up(tree)).toBe(false);
  const first = jest.fn();
  const last = jest.fn(() => expect(up(tree)).toBe(true));
  act(() => switchBehindCurtain(first));
  expect(up(tree)).toBe(true);
  act(() => switchBehindCurtain(last));
  expect(isSwitchingTheme()).toBe(true);
  await act(async () => { await jest.advanceTimersByTimeAsync(3000); });
  expect(first).not.toHaveBeenCalled();
  expect(last).toHaveBeenCalledTimes(1);
  expect(up(tree)).toBe(false);
  expect(isSwitchingTheme()).toBe(false);
  act(() => tree.unmount());
});

it("switches at once when no curtain is mounted", () => {
  const change = jest.fn();
  switchBehindCurtain(change);
  expect(change).toHaveBeenCalledTimes(1);
});
