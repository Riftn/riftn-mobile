import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", TouchableOpacity: "TouchableOpacity", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1, flatten: (style: unknown) => style },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (_: string, o?: { defaultValue?: string }) => o?.defaultValue ?? _ }) }));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/Music/SectionHeader", () => "SectionHeader");
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../hooks/useSearchFieldMaterial", () => ({ SEARCH_INPUT_CLEAR: {}, useSearchFieldMaterial: () => ({}) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "system" }) }));
jest.mock("../../components/ui/ListFade", () => ({ __esModule: true, default: "ListFade", fadeEdge: () => 0 }));
jest.mock("../../components/ui/LoadErrorState", () => "LoadErrorState");
jest.mock("../../components/page/PageKit", () => ({ PageTabs: "PageTabs", ScenePane: "ScenePane" }));
jest.mock("../../components/Feed/SkeletonBlock", () => "SkeletonBlock");
jest.mock("../../components/ui/glow", () => ({ glowLine: () => ({}) }));
jest.mock("../../components/ui/FadeEdgeRow", () => ({ CHIP_FADE: 0, FadeEdgeRow: "FadeEdgeRow" }));
jest.mock("../../components/Home/spaceMusicArtists", () => ({ spaceMusicChart: (rows: unknown[]) => rows }));

import ChartShelf from "../../components/Music/ChartShelf";

const rows = Array.from({ length: 50 }, (_, i) => ({ id: `r${i}`, title: `Talk ${i}` }));
const chart = (props: object) => (
  <ChartShelf compact icon="Mic" title="Talks" sorts={[{ value: "all", label: "All" }]} sort="all" onSort={jest.fn()}
    rows={rows} loading={false} emptyText="None" renderSelected={() => null} {...props} />
);

const draw = (props: object) => {
  let view!: ReactTestRenderer;
  act(() => { view = create(chart(props)); });
  return view;
};
const titles = (view: ReactTestRenderer) => view.root.findAll(node => (node.type as unknown) === "Text")
  .map(node => String(node.props.children)).filter(text => text.startsWith("Talk "));
const scrollers = (view: ReactTestRenderer) => view.root.findAll(node => (node.type as unknown) === "ListFade").length;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("keeps the short list with its own scroller among other charts", () => {
  const view = draw({});
  expect(scrollers(view)).toBe(1);
  expect(titles(view)).toHaveLength(50);
});

it("runs on down the page when it has the page to itself, a few rows at a time", () => {
  const onPick = jest.fn();
  const view = draw({ full: true, onPick });
  expect(scrollers(view)).toBe(0);
  expect(titles(view)).toHaveLength(12);
  for (let i = 0; i < 4; i++) act(() => { jest.advanceTimersByTime(60); });
  expect(titles(view)).toHaveLength(50);
  const keys = view.root.findAll(node => (node.type as unknown) === "TouchableOpacity");
  act(() => keys[keys.length - 1].props.onPress());
  expect(onPick).toHaveBeenCalledTimes(1);
});

it("leaves its own name to the tab when it has the page to itself, and keeps the search", () => {
  const head = (view: ReactTestRenderer) => view.root.findAll(node => (node.type as unknown) === "SectionHeader").length;
  expect(head(draw({ onSearchChange: jest.fn() }))).toBe(1);
  const view = draw({ full: true, onSearchChange: jest.fn() });
  expect(head(view)).toBe(0);
  expect(view.root.findAll(node => node.props.accessibilityLabel === "Search: Talks").length).toBeGreaterThan(0);
});
