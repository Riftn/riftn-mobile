import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import AppAlertHost from "../../components/common/AppAlertHost";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
const mockSystem = jest.fn();
jest.mock("react-native", () => ({
  View: "View", Text: "Text", ScrollView: "ScrollView", Pressable: "Pressable",
  Platform: { OS: "android" }, StyleSheet: { create: (s: unknown) => s },
  Alert: { alert: (...args: unknown[]) => mockSystem(...args) },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/GlassModal", () => "Modal");
jest.mock("../../components/page/PageKit", () => ({ KitButton: "KitButton" }));

const modal = (tree: ReactTestRenderer) => tree.root.findAll((node) => String(node.type) === "Modal")[0]?.props;
const button = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll((node) => String(node.type) === "KitButton" && node.props.label === label)[0]?.props
  ?? tree.root.findAll((node) => String(node.type) === "Pressable" && node.findAll((n) => n.props.children === label).length > 0)[0]?.props;

beforeEach(() => { jest.useFakeTimers(); mockSystem.mockClear(); });
afterEach(() => jest.useRealTimers());

it("answers a question in the app's own pop-up, one at a time, and hands the system one back", () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<AppAlertHost />); });
  expect(modal(tree)).toBeUndefined();
  const leave = jest.fn();
  const stay = jest.fn();
  act(() => {
    Alert.alert("Leave game?", "Your score is kept.", [{ text: "Cancel", style: "cancel", onPress: stay }, { text: "Leave", style: "destructive", onPress: leave }]);
    Alert.alert("Saved");
  });
  expect(mockSystem).not.toHaveBeenCalled();
  expect(modal(tree)).toMatchObject({ visible: true, dismissible: true });
  act(() => button(tree, "Leave").onPress());
  expect(leave).toHaveBeenCalledTimes(1);
  expect(stay).not.toHaveBeenCalled();
  // The second one takes its turn, with an OK of its own.
  expect(modal(tree).visible).toBe(true);
  act(() => button(tree, "common.ok").onPress());
  expect(modal(tree).visible).toBe(false);
  act(() => jest.runAllTimers());
  expect(modal(tree)).toBeUndefined();
  act(() => tree.unmount());
  Alert.alert("After");
  expect(mockSystem).toHaveBeenCalledTimes(1);
});

it("treats Back as the cancel button, and keeps a question that must be answered", () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<AppAlertHost />); });
  const cancel = jest.fn();
  act(() => Alert.alert("End stage?", undefined, [{ text: "Cancel", style: "cancel", onPress: cancel }, { text: "End" }]));
  act(() => modal(tree).onClose());
  expect(cancel).toHaveBeenCalledTimes(1);
  act(() => Alert.alert("Pick one", undefined, [{ text: "A" }, { text: "B" }]));
  expect(modal(tree).dismissible).toBe(false);
  act(() => tree.unmount());
});

it("fills the one thing to do, and nothing in a list to pick from", () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<AppAlertHost />); });
  act(() => Alert.alert("Choose media source", undefined, [{ text: "Photos" }, { text: "Files" }, { text: "Cancel", style: "cancel" }]));
  expect(button(tree, "Photos").variant).toBe("quiet");
  expect(button(tree, "Files").variant).toBe("quiet");
  act(() => button(tree, "Cancel").onPress());
  act(() => Alert.alert("Save?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Save" }]));
  expect(button(tree, "Save").variant).toBe("primary");
  act(() => tree.unmount());
});
