import React from "react";
import { Platform } from "react-native";
import { act, create } from "react-test-renderer";
import RouteLoadingShell from "../../navigation/RouteLoadingShell";

const mockGoBack = jest.fn();
let mockLook: { theme: string; skin?: object } = { theme: "winter", skin: {} };
let mockWidth = 390;
jest.mock("../../components/theme/CardFrost", () => ({ FrostAt: "FrostAt", FrostCard: "View", useCardFrost: () => false }));
jest.mock("../../components/ui/NavPillSurface", () => ({ __esModule: true, default: "NavPillSurface" }));
jest.mock('../../components/ui/FeedPillSurface', () => ({ FeedPillSurface: 'FeedPillSurface', FeedPillBrackets: 'FeedPillBrackets' }));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ canGoBack: () => true, goBack: mockGoBack }) }));
jest.mock("react-native", () => ({
  View: "View", Pressable: "Pressable", Platform: { OS: "android" },
  StyleSheet: { absoluteFill: {} },
  Dimensions: { get: () => ({ width: mockWidth, height: 844 }), addEventListener: () => ({ remove() {} }) },
}));
jest.mock("../../context/ThemeContext", () => ({
  useAppTheme: () => ({ isLight: false, pageColors: { background: "#000" }, ...mockLook }),
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24 }) }));
jest.mock("../../components/Feed/SkeletonBlock", () => ({ __esModule: true, default: "SkeletonBlock" }));
jest.mock("../../components/Home/PostFeedNav", () => ({ __esModule: true, default: "PostFeedNav" }));

function open(route: string, params?: object) {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<RouteLoadingShell route={{ name: route, params }} />); });
  return tree;
}

// A link to a post showed an empty page, then three grey rows, then the bars
// and the post: three layouts before the one that stayed.
it.each(["FeedDetail", "PostResolver", "PostResolverNewPost"])("%s opens under the bars the post keeps", (route) => {
  mockLook = { theme: "winter", skin: {} };
  const tree = open(route);
  const bars = tree.root.findByType("PostFeedNav" as any);
  expect(bars.props.withLogo).toBe(true);
  expect(tree.root.findAllByProps({ testID: "post-creator-placeholder" }).length).toBeGreaterThan(0);
  act(() => bars.props.onBack());
  expect(mockGoBack).toHaveBeenCalled();
  act(() => tree.unmount());
});

// The page has no status bar padding of its own, so padding here put the bars
// 24 points lower until the post arrived.
it("starts where the post page starts", () => {
  for (const [os, params, top] of [["android", { overDrawer: true }, 0], ["ios", {}, 0], ["ios", { overDrawer: true }, 24], ["ios", { fromStory: true }, 24]] as const) {
    (Platform as { OS: string }).OS = os;
    const tree = open("FeedDetail", params);
    expect(tree.root.findAllByProps({ testID: "route-loading-shell" })[0].props.style.paddingTop).toBeUndefined();
    expect(tree.root.findAllByProps({ testID: "post-page-opening" })[0].props.style.paddingTop).toBe(top);
    act(() => tree.unmount());
  }
  (Platform as { OS: string }).OS = "android";
});

it("a clip opens on the bare page its player fills", () => {
  const tree = open("PostResolverClip");
  expect(tree.root.findAllByType("PostFeedNav" as any)).toHaveLength(0);
  act(() => tree.unmount());
});

it("has no logo bar where the post page has none", () => {
  mockLook = { theme: "immersive" };
  expect(open("FeedDetail").root.findByType("PostFeedNav" as any).props.withLogo).toBe(false);
  mockLook = { theme: "winter", skin: {} };
  mockWidth = 800;
  expect(open("FeedDetail").root.findByType("PostFeedNav" as any).props.withLogo).toBe(false);
  mockWidth = 390;
});
