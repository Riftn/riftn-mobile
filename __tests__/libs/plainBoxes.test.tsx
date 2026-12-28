import React from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";

// The real styling runtime needs a device. What is under test is what goes around it.
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "android" }, View: "View", Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", FlatList: "FlatList",
  StyleSheet: { flatten: (style: unknown) => style },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { isPlain } = require("../../libs/jsx/plain");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { jsx } = require("../../libs/jsx/jsx-runtime");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { opaqueStyles } = require("react-native-css-interop/dist/runtime/native/styles");

it("sends boxes without a class straight to React", () => {
  for (const type of [View, Pressable, ScrollView]) {
    expect(isPlain(type, { style: { width: 1 } })).toBe(true);
    expect(isPlain(type, {})).toBe(true);
  }
  const box = jsx(View, { style: { width: 1 }, children: null }, "a");
  expect(React.isValidElement(box)).toBe(true);
  expect([box.type, box.key, box.props]).toEqual([View, "a", { style: { width: 1 }, children: null }]);
});

it("leaves a box alone whose class can come and go", () => {
  expect(isPlain(View, { className: undefined })).toBe(false);
  expect(isPlain(ScrollView, { contentContainerClassName: "p-2" })).toBe(false);
});

it("leaves words, lists and styles only NativeWind can read to NativeWind", () => {
  expect(isPlain(Text, {})).toBe(false);
  expect(isPlain(FlatList, {})).toBe(false);
  const handedDown = {};
  opaqueStyles.set(handedDown, {});
  expect(isPlain(View, { style: [{ width: 1 }, [handedDown]] })).toBe(false);
  expect(isPlain(ScrollView, { contentContainerStyle: handedDown })).toBe(false);
});
