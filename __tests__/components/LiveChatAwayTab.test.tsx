import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { LiveChatAwayTab } from "../../components/LiveViewer/LiveChatAwayTab";
import { StreamActivityType } from "../../services/enums/livestream.enum";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Text: "Text", Pressable: "Pressable", StyleSheet: { flatten: (s: unknown) => s } }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: { View: "Animated.View" }, SlideInLeft: { duration: () => undefined } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/Icon", () => "Icon");

const line = (id: string, address = "0xb", status: string = StreamActivityType.MESSAGE) => ({ id, address, status }) as any;

it("counts what others said since, and brings the chat back", () => {
  const open = jest.fn();
  const before = [line("1"), line("2")];
  const view = render(<LiveChatAwayTab activities={before} me="0xa" onOpen={open} />);
  expect(view.queryByText("1")).toBeNull();
  view.rerender(<LiveChatAwayTab activities={[...before, line("3"), line("4", "0xa"), line("5", "0xb", StreamActivityType.JOINED)]} me="0xa" onOpen={open} />);
  expect(view.getByText("1")).toBeTruthy();
  fireEvent.press(view.getByTestId("live-chat-tab"));
  expect(open).toHaveBeenCalledTimes(1);
});
