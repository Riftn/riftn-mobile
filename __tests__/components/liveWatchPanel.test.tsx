import React from "react";
import { act, create } from "react-test-renderer";
import { Pressable, Text } from "react-native";
import LiveWatchPanel, { liveChatHeight, liveChatInset, livePanelWidth, showLivePanel } from "../../components/LiveViewer/LiveWatchPanel";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1 },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("../../components/ui/Icon", () => "Icon");

it("opens live chat over the video, keeps replay defaults and scopes tablet choices to a room", () => {
  const choice = { room: "one", open: true };
  expect(showLivePanel(0, true, "one", choice)).toBe(false);
  expect(showLivePanel(384, true, "one", null)).toBe(false);
  expect(showLivePanel(384, true, "one", choice)).toBe(true);
  expect(showLivePanel(384, true, "two", choice)).toBe(false);
  expect(showLivePanel(384, false, "two", null)).toBe(true);
});

it("keeps phone chat on the picture and offers a side panel on wide screens", () => {
  expect(livePanelWidth(390)).toBe(0);
  expect(livePanelWidth(1023)).toBe(0);
  expect(livePanelWidth(1024)).toBe(368);
  expect(livePanelWidth(1280)).toBe(384);
  expect(livePanelWidth(1920)).toBe(416);
});

it("shares the tablet equally with a portrait live stream or replay", () => {
  const portrait = { width: 360, height: 640 };
  expect(livePanelWidth(390, portrait)).toBe(0);
  expect(livePanelWidth(1024, portrait)).toBe(512);
  expect(livePanelWidth(1366, portrait)).toBe(683);
  expect(livePanelWidth(1280, { width: 1280, height: 720 })).toBe(384);
});

it("bounds chat to the centered picture without shortening portrait video or cover crops", () => {
  const wide = { width: 1920, height: 1080 };
  expect(liveChatInset(896, 800, wide, false)).toBe(148);
  expect(liveChatInset(896, 460, wide, false)).toBe(0);
  expect(liveChatInset(896, 800, { width: 720, height: 1280 }, false)).toBe(0);
  expect(liveChatInset(896, 800, wide, true)).toBe(0);
  expect(liveChatInset(896, 800, { width: 0, height: 0 }, false)).toBe(0);
});

it("lets chat reach over half an upright screen and fill the band under a wide picture", () => {
  expect(liveChatHeight(800, false, null)).toBe(336);
  expect(liveChatHeight(800, true, null)).toBe(112);
  expect(liveChatHeight(800, false, 300.6)).toBe(244);
  expect(liveChatHeight(800, false, 10)).toBe(64);
  expect(liveChatHeight(800, true, 10)).toBe(48);
});

it("keeps options in the outer corner above a letterboxed stream and reopens the same room", () => {
  const onOptions = jest.fn();
  const onToggle = jest.fn();
  const panel = (open: boolean) => (
    <LiveWatchPanel width={384} verticalInset={148} open={open} onToggle={onToggle} onOptions={onOptions}>
      <Text>Room</Text>
    </LiveWatchPanel>
  );
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(panel(true)); });
  const room = tree.root.findAllByType(Text).find(node => node.props.children === "Room")!;
  const buttons = () => tree.root.findAllByType(Pressable);
  expect(buttons().map(b => b.props.accessibilityLabel)).toEqual(["postOptions.options"]);
  expect(Object.assign({}, ...buttons()[0].props.style)).toMatchObject({
    position: "absolute", top: 12, right: 12, width: 44, height: 44,
  });
  act(() => { buttons()[0].props.onPress(); });
  expect(onOptions).toHaveBeenCalledTimes(1);
  expect(onToggle).not.toHaveBeenCalled();
  act(() => { tree.update(panel(false)); });
  expect(buttons().map(b => b.props.accessibilityLabel)).toEqual(["liveViewer.showChat"]);
  act(() => { buttons()[0].props.onPress(); });
  expect(tree.root.findByType(Text)).toBe(room);
  expect(onToggle).toHaveBeenCalledTimes(1);
  act(() => { tree.update(panel(true)); });
  expect(tree.root.findAllByType(Text)).toContain(room);
  act(() => { tree.unmount(); });
});
