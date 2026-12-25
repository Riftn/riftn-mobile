import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, Text: "Text", View: "View" }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: { View: "AnimatedView" }, FadeIn: { duration: () => undefined } }));
jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (_key: string, fallback: unknown) => (typeof fallback === "string" ? fallback : "") }) }));
jest.mock("../../components/ui/GlassModal", () => "GlassModal");
jest.mock("../../components/ui/PrimaryButton", () => "PrimaryButton");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "system" }) }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => null }));
jest.mock("../../hooks/useNotificationKeeps", () => ({ isInForLater: () => false }));
jest.mock("../../libs/reminder-times", () => ({
  reminderChoices: () => [{ key: "tomorrow", at: new Date(2030, 0, 1, 9) }], reminderWhen: () => "09:00",
}));
jest.mock("../../libs/date.util", () => ({ formatClockTime: () => "09:00" }));
jest.mock("../../libs/toast", () => ({}));
jest.mock("../../libs/notificationMute", () => ({ notificationMuteKey: () => null }));
jest.mock("../../theme/motion", () => ({ MOTION: {} }));

import NotificationMuteSheet from "../../components/Notifications/NotificationMuteSheet";

it("a pull on the date wheels turns them and leaves the sheet where it is", () => {
  let view!: ReactTestRenderer;
  act(() => {
    view = create(
      <NotificationMuteSheet visible initialView="times" onClose={() => {}}
        keepTarget={{ row: { _id: "a" } as never }} keepActions={{ save: jest.fn(), finish: jest.fn() }} />,
    );
  });
  const sheet = () => view.root.findByType("GlassModal" as never).props;
  expect(sheet().dragFromContent).toBe(true);
  act(() => view.root.findByProps({ title: "Pick a time" }).props.onPress());
  expect(view.root.findAllByType("DateTimePicker" as never)).toHaveLength(1);
  expect(sheet().dragFromContent).toBe(false);
});
