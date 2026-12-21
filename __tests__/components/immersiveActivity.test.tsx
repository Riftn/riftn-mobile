import React from "react";
import { Text } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { ImmersiveActivity } from "../../components/Home/ImmersiveActivity";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Text: "Text", Pressable: "Pressable", StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ colors: { foreground: "white" } }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: () => "Activity" }) }));

it("opens and closes the original shortcuts and story shelf from a compact Home control", () => {
  const page = render(<ImmersiveActivity><Text>Shortcuts</Text><Text>Stories</Text></ImmersiveActivity>);
  expect(page.queryByText("Stories")).toBeNull();
  fireEvent.press(page.getByText("Activity +"));
  expect(page.getByText("Shortcuts")).toBeTruthy();
  expect(page.getByText("Stories")).toBeTruthy();
  fireEvent.press(page.getByText("Activity −"));
  expect(page.queryByText("Shortcuts")).toBeNull();
});
