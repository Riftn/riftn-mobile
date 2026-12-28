import React from "react";
import { act, create } from "react-test-renderer";
import { Platform } from "react-native";
import PageSafeArea from "../../components/common/PageSafeArea";
import { BetweenBars } from "../../components/common/WindowEdges";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Platform: { OS: "ios" }, StyleSheet: { absoluteFill: {} } }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView", useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));

const safe = (page: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(page); });
  const found = tree.root.findAllByType("SafeAreaView" as never).length;
  act(() => tree.unmount());
  return found;
};

it("leaves the room for the clock and the home line once on iPhone", () => {
  Platform.OS = "ios";
  // The first pages of the app stand in a frame that leaves it already.
  expect(safe(<BetweenBars><PageSafeArea>welcome</PageSafeArea></BetweenBars>)).toBe(0);
  // A sheet, and a pop-up over such a page, still leave their own.
  expect(safe(<PageSafeArea>sheet</PageSafeArea>)).toBe(1);
  expect(safe(<BetweenBars><PageSafeArea above>pop-up</PageSafeArea></BetweenBars>)).toBe(1);
});
