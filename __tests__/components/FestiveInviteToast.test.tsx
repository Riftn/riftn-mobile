import React from "react";
import { fireEvent, render } from "@testing-library/react-native";

const mockCustom = jest.fn();
jest.mock("sonner-native", () => ({ toast: { custom: (...a: unknown[]) => mockCustom(...a), dismiss: jest.fn() } }));

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Switch: "Switch", TouchableOpacity: "TouchableOpacity",
  StyleSheet: { flatten: (style: unknown) => style },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/GlassToast", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("../../components/ui/CustomSwitch", () => {
  const { Switch } = require("react-native");
  return { __esModule: true, default: Switch };
});

let mockTheme = "hazy";
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ themeChoice: mockTheme }) }));

import { showFestiveInviteToast } from "../../components/theme/FestiveInviteToast";

// A fresh element each time, so a rerender reads the theme again.
const card = () => React.cloneElement(mockCustom.mock.calls[0][0] as React.ReactElement);

it("switches to Winter Drops and back to the theme they had", () => {
  const setTheme = jest.fn((theme: string) => { mockTheme = theme; });
  showFestiveInviteToast("hazy", setTheme);
  const view = render(card());
  expect(view.UNSAFE_getByType("Switch" as never).props.value).toBe(false);
  expect(setTheme).not.toHaveBeenCalled();

  fireEvent(view.UNSAFE_getByType("Switch" as never), "valueChange");
  expect(setTheme).toHaveBeenLastCalledWith("winter");
  view.rerender(card());
  expect(view.UNSAFE_getByType("Switch" as never).props.value).toBe(true);

  fireEvent(view.UNSAFE_getByType("Switch" as never), "valueChange");
  expect(setTheme).toHaveBeenLastCalledWith("hazy");
});
