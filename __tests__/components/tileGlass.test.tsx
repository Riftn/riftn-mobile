import React from "react";
import { act, create } from "react-test-renderer";
import { StyleSheet } from "react-native";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mockApp: any = {};
let mockFrostUp = true;
jest.mock("react-native-css-interop/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View",
  StyleSheet: { create: (s: any) => s, absoluteFill: { position: "absolute" }, flatten: (s: any) => Object.assign({}, ...[s].flat(9).filter(Boolean)) },
}));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => mockApp }));
jest.mock("../../components/theme/CardFrost", () => ({ CardFrost: "CardFrost", useCardFrost: () => mockFrostUp }));

import { SceneGlass } from "../../components/page/tileGlass";
import { OnPaneContext } from "../../components/page/openPage";

const card = { backgroundColor: "rgba(9,26,44,0.45)", borderColor: "rgba(185,227,255,0.19)", borderWidth: 1, borderRadius: 16 };
const draw = (onPane = false) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<OnPaneContext.Provider value={onPane}><SceneGlass radius={8} /></OnPaneContext.Provider>); });
  return tree.root;
};

beforeEach(() => {
  mockFrostUp = true;
  Object.assign(mockApp, { theme: "winter", isMinimal: false, isLight: false, skin: { backdrop: true, card } });
});

it("lays the theme's blurred glass in a box that stands on the scenery", () => {
  const root = draw();
  expect(StyleSheet.flatten(root.findByType("View" as any).props.style)).toMatchObject({ backgroundColor: "transparent", borderColor: card.borderColor, borderRadius: 8 });
  expect(root.findByType("CardFrost" as any).props).toMatchObject({ page: true, radius: 8, tint: card.backgroundColor });
});

it("keeps the theme's tint until the blurred picture is there", () => {
  mockFrostUp = false;
  const root = draw();
  expect(StyleSheet.flatten(root.findByType("View" as any).props.style)).toMatchObject({ backgroundColor: card.backgroundColor });
  expect(root.findAllByType("CardFrost" as any)).toHaveLength(0);
});

it("adds nothing on a pane, on a flat theme or on Scroller", () => {
  expect(draw(true).findAllByType("View" as any)).toHaveLength(0);
  Object.assign(mockApp, { theme: "system", skin: null });
  expect(draw().findAllByType("View" as any)).toHaveLength(0);
  Object.assign(mockApp, { theme: "scroller", skin: { card } });
  expect(draw().findAllByType("View" as any)).toHaveLength(0);
});
