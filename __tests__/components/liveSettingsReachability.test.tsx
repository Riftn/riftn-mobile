import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { withTiming } from "react-native-reanimated";
import LiveSettingsPanel, { INITIAL_LIVE_SETTINGS } from "../../components/Upload/LiveSettingsPanel";

jest.mock("react-native", () => ({
  View: "View", ScrollView: "ScrollView", Text: "Text", TextInput: "TextInput",
  TouchableOpacity: "View", Pressable: "View", StyleSheet: { flatten: (style: unknown) => style },
}));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" }, t: (key: string) => key }) }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  useSharedValue: (value: number) => require("react").useRef({ value }).current,
  useAnimatedStyle: (style: () => unknown) => style(),
  withTiming: jest.fn((value: number) => value),
}));
jest.mock("../../hooks/useSurfaceDraft", () => ({
  useSurfaceDraft: (_key: string, value: string) => [value, { initialize: jest.fn() }],
}));
jest.mock("../../components/LiveStudio/QuickControls", () => ({ RecordingOffSwitch: () => null }));
jest.mock("../../components/common/DhbCoin", () => ({ DhbCoin: () => null }));
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../components/ui/GlassIndicator", () => () => null);
jest.mock("../../components/ui/PrimaryButton", () => () => null);
jest.mock("../../components/ui/MediaActionIcon", () => () => null);
jest.mock("../../components/Upload/ScheduleSheet", () => () => null);
jest.mock("../../components/ui/CustomSwitch", () => (props: { accessibilityLabel?: string }) =>
  require("react").createElement(require("react-native").Pressable, { ...props, accessible: true, accessibilityRole: "switch" }));

it("names each settings switch and keeps private-only controls conditional", () => {
  const onChange = jest.fn();
  const state = { ...INITIAL_LIVE_SETTINGS, isPrivate: true };
  const view = render(<LiveSettingsPanel state={state} onChange={onChange} />);
  for (const name of ["privateLive.switch", "privateLive.noteSwitch", "live.liveChat", "live.bigEvent", "upload.schedule"]) {
    expect(view.getByRole("switch", { name })).toBeTruthy();
  }
  fireEvent(view.getByLabelText("live.liveChat"), "valueChange", false);
  expect(onChange).toHaveBeenCalledWith({ ...state, enableChat: false });
  view.rerender(<LiveSettingsPanel state={INITIAL_LIVE_SETTINGS} onChange={onChange} />);
  expect(view.queryByLabelText("privateLive.noteSwitch")).toBeNull();
});

it("keeps the last settings row and its editor in the scroll area above the footer", () => {
  const view = render(<LiveSettingsPanel state={INITIAL_LIVE_SETTINGS} onChange={jest.fn()} />);
  const scroll = view.UNSAFE_getByType(ScrollView);
  expect(scroll.props.keyboardShouldPersistTaps).toBe("handled");
  const tip = view.getByLabelText("live.minTip");
  expect(tip.props.accessibilityState.expanded).toBe(false);
  expect(view.queryByLabelText("upload.minTipAmount")).toBeNull();
  fireEvent.press(tip);
  const input = view.getByLabelText("upload.minTipAmount");
  // A larger text size can push the actions below the usual 130 pt editor.
  fireEvent(input, "layout", { nativeEvent: { layout: { height: 184 } } });
  expect(withTiming).toHaveBeenCalledWith(184, expect.anything());
  fireEvent.press(view.getByText("common.cancel"));
  expect(view.queryByLabelText("upload.minTipAmount")).toBeNull();
});
