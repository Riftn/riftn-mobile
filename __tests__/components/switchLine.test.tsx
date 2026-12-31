import React from "react";
import renderer, { act } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Pressable: "Pressable", View: "View", Text: "Text", StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => Object.assign({}, ...[s].flat(9).filter(Boolean)) } }));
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
import SwitchLine from "../../components/ui/SwitchLine";

const line = (props: { value: boolean; disabled?: boolean; onValueChange: (next: boolean) => void }) => (
  <SwitchLine><CustomSwitch {...props} /></SwitchLine>
);
/** A tap on the words, beside the switch itself. */
const tapWords = (tree: renderer.ReactTestRenderer) => act(() => tree.root.findAll((n) => (n.type as unknown) === "Pressable")[0].props.onPress());

describe("the line a switch stands in", () => {
  it("flips the switch once per tap, always from where the switch stands now", () => {
    const flip = jest.fn();
    let tree!: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(line({ value: false, onValueChange: flip })); });
    tapWords(tree);
    expect(flip.mock.calls).toEqual([[true]]);
    act(() => tree.update(line({ value: true, onValueChange: flip })));
    tapWords(tree);
    expect(flip.mock.calls).toEqual([[true], [false]]);
  });

  it("leaves a switch alone that can't be changed", () => {
    const flip = jest.fn();
    let tree!: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(line({ value: false, disabled: true, onValueChange: flip })); });
    tapWords(tree);
    expect(flip).not.toHaveBeenCalled();
  });

  it("stays out of a screen reader's way", () => {
    let tree!: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(line({ value: false, onValueChange: () => {} })); });
    expect(tree.root.findAll((n) => (n.type as unknown) === "Pressable")[0].props.accessible).toBe(false);
  });
});
