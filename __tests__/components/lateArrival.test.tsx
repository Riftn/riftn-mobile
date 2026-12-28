import React from "react";
import { Text } from "react-native";
import { render } from "@testing-library/react-native";
import LateArrival from "../../components/common/LateArrival";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text" }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "Animated.View" },
  Easing: { bezier: () => () => 0 },
  runOnJS: (fn: unknown) => fn,
  useReducedMotion: () => false,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
}));

const card = <Text testID="card">Books</Text>;

test("a card that was already there takes its place at once", () => {
  const { toJSON } = render(<LateArrival late={false}>{card}</LateArrival>);
  expect((toJSON() as { type: string }).type).toBe("Text");
});

test("a card that lands late starts with no height, so nothing below it jumps", () => {
  const { toJSON } = render(<LateArrival late>{card}</LateArrival>);
  const root = toJSON() as { props: { style: unknown } };
  expect(root.props.style).toEqual([{ overflow: "hidden" }, { height: 0 }]);
  expect(JSON.stringify(root)).toContain("Books");
});
