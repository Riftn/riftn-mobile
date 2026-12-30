import React from "react";
import { act, create } from "react-test-renderer";
import { LinearGradient } from "expo-linear-gradient";
import RouteLoadingShell from "../../navigation/RouteLoadingShell";
import ScreenBones, { screenBonesFor } from "../../components/skeleton/ScreenBones";

jest.mock("../../components/theme/CardFrost", () => ({ FrostAt: "FrostAt", useCardFrost: () => false }));
jest.mock("../../components/ui/NavPillSurface", () => ({ __esModule: true, default: "NavPillSurface" }));
jest.mock('../../components/ui/FeedPillSurface', () => ({ FeedPillSurface: 'FeedPillSurface'}));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ canGoBack: () => false }) }));
jest.mock("react-native", () => ({ StatusBar: "StatusBar",
  View: "View", Pressable: "Pressable", Platform: { OS: "ios" },
  StyleSheet: { absoluteFill: {} },
  useWindowDimensions: () => ({ width: 360 }),
  AccessibilityInfo: {},
  Easing: { linear: jest.fn() },
  Animated: {
    View: "AnimatedView",
    Value: jest.fn(() => ({ interpolate: jest.fn() })),
    timing: jest.fn(),
    loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
  },
}));

let mockIsLight = true;
jest.mock("../../context/ThemeContext", () => ({
  useAppTheme: () => ({
    theme: "system",
    themeChoice: mockIsLight ? "system-light" : "system",
    isLight: mockIsLight,
    pageColors: { background: mockIsLight ? "#fafafa" : "#09090b" },
  }),
}));
jest.mock("../../components/DeHubLoader", () => ({ ButtonLoader: "ButtonLoader" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));

it("uses the active page background in light and dark mode", () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<RouteLoadingShell />); });
  // Light: the fill the colour pass leaves alone, not a plain white it would turn black.
  expect(tree.root.findByProps({ testID: "route-loading-shell" }).props.style.backgroundColor).toBe("hsla(0,0%,100%,1)");
  expect(tree.root.findAllByType(LinearGradient)).toHaveLength(0);

  mockIsLight = false;
  act(() => tree.update(<RouteLoadingShell />));
  expect(tree.root.findByProps({ testID: "route-loading-shell" }).props.style.backgroundColor).toBe("#09090b");
  expect(tree.root.findAllByType(LinearGradient)).toHaveLength(0);
  act(() => tree.unmount());
});

it("opens Settings with the same title and word tabs in both Legacy tones", () => {
  const route = { name: "AccountSettings" };
  const plain = screenBonesFor(route.name, "plain");
  expect(plain).toBeDefined();
  expect(plain).not.toEqual(screenBonesFor(route.name, "light"));
  let tree!: ReturnType<typeof create>;
  mockIsLight = true;
  act(() => { tree = create(<RouteLoadingShell route={route} />); });
  expect(tree.root.findByType(ScreenBones).props.entry).toEqual(plain);
  mockIsLight = false;
  act(() => tree.update(<RouteLoadingShell route={route} />));
  expect(tree.root.findByType(ScreenBones).props.entry).toEqual(plain);
  act(() => tree.unmount());
});

it("opens a game on black with the ring, in light mode too", () => {
  mockIsLight = true;
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<RouteLoadingShell route={{ name: "ArcadeGame" }} />); });
  expect(tree.root.findByProps({ testID: "route-loading-shell" }).props.style.backgroundColor).toBe("#000");
  expect(tree.root.findAllByType("ButtonLoader" as never)).toHaveLength(1);
  act(() => tree.unmount());
});
