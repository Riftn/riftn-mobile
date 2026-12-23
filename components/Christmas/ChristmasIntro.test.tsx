import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import ChristmasIntro from "./ChristmasIntro";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "ios" }, View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "AnimatedView" },
  useReducedMotion: () => false,
  useSharedValue: (value: number) => require("react").useRef({ value }).current,
  useAnimatedStyle: (read: () => unknown) => read(),
  Easing: { in: jest.fn(), out: jest.fn() },
  runOnJS: (fn: () => void) => fn,
  withDelay: (_: number, animation: number) => animation,
  withTiming: (value: number, _: unknown, done?: (ok: boolean) => void) => {
    done?.(true);
    return value;
  },
}));
jest.mock("react-native-webview", () => ({ WebView: "WebView" }));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => "ltr" } }),
}));
jest.mock("../../libs/bootReveal", () => ({ bootRevealed: true }));
jest.mock("../../hooks/useAppPrefs", () => ({
  getAppPrefs: () => ({ animations: true, christmasIntro: true }),
}));
jest.mock("../../config/storefront", () => ({ IS_APP_STORE_BUILD: true }));
jest.mock("../common/RiftnMoveIntro", () => ({ riftnMoveIntroShownThisOpen: () => false }));
jest.mock("./christmasSeen", () => ({ claimChristmasIntroOnce: async () => true }));
jest.mock("./christmasDocument", () => ({ christmasDocument: () => "<canvas/>" }));

afterEach(() => { jest.useRealTimers(); });

it("shows native text before loading the scene and counts delayed paint toward the deadline", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 25));
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<ChristmasIntro />); });
  expect(tree.root.findByProps({ accessibilityRole: "button" }).props.accessibilityLabel)
    .toBe("settings.christmasIntroGreeting");
  expect(tree.root.findByProps({ children: "settings.christmasIntroGreeting" })).toBeDefined();
  expect(tree.root.findAllByProps({ javaScriptEnabled: true })).toHaveLength(0);

  act(() => { jest.advanceTimersByTime(1200); });
  const scene = tree.root.findByProps({ javaScriptEnabled: true });
  act(() => { scene.props.onMessage({ nativeEvent: { data: "painted" } }); });
  act(() => { jest.advanceTimersByTime(3299); });
  expect(tree.toJSON()).not.toBeNull();
  act(() => { jest.advanceTimersByTime(1); });
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});
