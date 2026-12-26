import React from "react";
import { render } from "@testing-library/react-native";
import CallNoteCard from "../../components/DM/CallNoteCard";
import { shouldShowCallCard } from "../../libs/callNote";

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { create: (s: object) => s, flatten: (s: object) => s },
}));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/CallContext", () => ({ useCall: () => ({}) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ pageColors: {} }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it("shows the phone and duration for a completed call without a peer action", () => {
  const row = { msgType: "tip", content: "📞 Voice call ended · 02:14" };
  expect(shouldShowCallCard(row)).toBe(true);
  const view = render(<CallNoteCard content={row.content} time="12:00" isMine={false} />);
  expect(view.root.findByProps({ name: "Phone" })).toBeTruthy();
  expect(view.getByText(/02:14/)).toBeTruthy();
  expect(view.queryByRole("button")).toBeNull();
});
