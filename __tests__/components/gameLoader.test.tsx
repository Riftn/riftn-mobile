import React from "react";
import { act, create } from "react-test-renderer";
import GameLoader from "../../components/games/GameLoader";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { absoluteFill: {}, absoluteFillObject: {}, create: (styles: object) => styles },
}));
jest.mock("react-native-reanimated", () => ({
  useReducedMotion: () => false,
}));
jest.mock("react-native-webview", () => ({ WebView: "WebView" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it("lets the game start, offers a way past it only after a while, and goes once it has opened", () => {
  jest.useFakeTimers();
  const onDrawn = jest.fn(), onDismiss = jest.fn(), onGone = jest.fn();
  const loader = (open: boolean) => <GameLoader slug="okey" title="Okey 101" tauMs={900} open={open} onGone={onGone} onDrawn={onDrawn} onDismiss={onDismiss} />;
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(loader(false)); });
  expect(tree.root.findByType("WebView" as never).props.source.html).toContain("Okey 101");
  act(() => { jest.advanceTimersByTime(1000); });
  expect(onDrawn).toHaveBeenCalled();
  expect(tree.root.findAllByType("Pressable" as never)).toHaveLength(0);
  act(() => { jest.advanceTimersByTime(20_000); });
  tree.root.findByType("Pressable" as never).props.onPress();
  expect(onDismiss).toHaveBeenCalled();
  act(() => tree.update(loader(true)));
  expect(onGone).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(1000); });
  expect(onGone).toHaveBeenCalled();
  act(() => tree.unmount());
  jest.useRealTimers();
});
