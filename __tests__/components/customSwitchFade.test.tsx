import React from "react";
import renderer, { act } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Pressable: "Pressable", View: "View", StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => Object.assign({}, ...[s].flat(9).filter(Boolean)) } }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "AnimatedView" },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
  interpolateColor: () => "#000",
}));
jest.mock("../../context/ThemeContext", () => ({
  useAppTheme: () => ({ theme: "system", isLight: false, pageColors: { neutrals: {}, accent: "#fff", accentForeground: "#000", accentSecondary: "#888" } }),
}));
jest.mock("../../libs/jsx/tone", () => ({ KeepDarkScope: ({ children }: { children: React.ReactNode }) => children }));

import CustomSwitch from "../../components/ui/CustomSwitch";

const look = (tree: renderer.ReactTestRenderer) => JSON.stringify(tree.toJSON());

describe("a switch that is locked while it saves", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("does not fade for a short save, only for a long one", () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<CustomSwitch value onValueChange={() => {}} />); });
    const bright = look(tree);
    act(() => tree.update(<CustomSwitch value disabled onValueChange={() => {}} />));
    act(() => { jest.advanceTimersByTime(400); });
    expect(look(tree)).not.toContain('"opacity"');
    act(() => { jest.advanceTimersByTime(400); });
    expect(look(tree)).toContain('"opacity":0.65');
    act(() => tree.update(<CustomSwitch value onValueChange={() => {}} />));
    expect(look(tree)).toBe(bright);
  });
});
