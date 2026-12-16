import React from "react";
import { act, create } from "react-test-renderer";
import { Pressable, Text } from "react-native";
import LiveWatchPanel, { livePanelWidth } from "../../components/LiveViewer/LiveWatchPanel";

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

it("keeps phone chat on the picture and reserves the side panel immediately on wide screens", () => {
  expect(livePanelWidth(390)).toBe(0);
  expect(livePanelWidth(1023)).toBe(0);
  expect(livePanelWidth(1024)).toBe(368);
  expect(livePanelWidth(1280)).toBe(384);
  expect(livePanelWidth(1920)).toBe(416);
});

it("groups stream options with close and leaves a way back to the same room", () => {
  const onOptions = jest.fn();
  const onToggle = jest.fn();
  const panel = (open: boolean) => (
    <LiveWatchPanel width={384} open={open} onToggle={onToggle} onOptions={onOptions}>
      <Text>Room</Text>
    </LiveWatchPanel>
  );
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(panel(true)); });
  const room = tree.root.findAllByType(Text).find(node => node.props.children === "Room")!;
  const buttons = () => tree.root.findAllByType(Pressable);
  expect(buttons().map(b => b.props.accessibilityLabel)).toEqual(["postOptions.options", "liveViewer.hideChat"]);
  act(() => { buttons()[0].props.onPress(); buttons()[1].props.onPress(); });
  expect(onOptions).toHaveBeenCalledTimes(1);
  act(() => { tree.update(panel(false)); });
  expect(buttons().map(b => b.props.accessibilityLabel)).toEqual(["liveViewer.showChat"]);
  act(() => { buttons()[0].props.onPress(); });
  expect(tree.root.findByType(Text)).toBe(room);
  expect(onToggle).toHaveBeenCalledTimes(2);
  act(() => { tree.update(panel(true)); });
  expect(tree.root.findAllByType(Text)).toContain(room);
  act(() => { tree.unmount(); });
});
