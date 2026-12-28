import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { PremiumMark } from "../../components/Premium/PremiumMark";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-native-svg", () => ({ __esModule: true, default: "Svg", Path: "Path" }));
jest.mock("../../hooks/usePremiumStatus", () => ({ usePremiumLook: (address?: string | null) => (address === "0xpaid" ? "tick" : address === "0xcrown" ? "crown" : null) }));
jest.mock("../../components/ui/GlassModal", () => ({
  __esModule: true,
  default: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));

jest.mock("../../components/Premium/PremiumPicker", () => ({
  PremiumSheet: ({ open, onClose }: { open: boolean; onClose: () => void }) => (open ? require("react").createElement("Pressable", { testID: "plans", onPress: onClose }) : null),
}));

describe("PremiumMark", () => {
  it("draws nothing for someone without Premium", () => {
    expect(render(<PremiumMark address="0xother" />).toJSON()).toBeNull();
  });

  it("shows the animal badge unless the tick replaces it", () => {
    const { Text } = require("react-native");
    expect(render(<PremiumMark address="0xother"><Text>animal</Text></PremiumMark>).queryByText("animal")).toBeTruthy();
    expect(render(<PremiumMark address="0xpaid"><Text>animal</Text></PremiumMark>).queryByText("animal")).toBeNull();
  });

  it("draws the crown for those who picked it", () => {
    const screen = render(<PremiumMark address="0xcrown" />);
    fireEvent.press(screen.getByTestId("premium-mark"), { stopPropagation: jest.fn() });
    expect(screen.getByText("premiumPlan.crownAbout")).toBeTruthy();
  });

  it("explains itself on a tap and leads to the plans", () => {
    const screen = render(<PremiumMark address="0xpaid" />);
    expect(screen.queryByTestId("premium-note")).toBeNull();
    fireEvent.press(screen.getByTestId("premium-mark"), { stopPropagation: jest.fn() });
    expect(screen.getByText("premiumPlan.tickAbout")).toBeTruthy();
    fireEvent.press(screen.getByText("premiumPlan.tickMore"));
    expect(screen.queryByTestId("premium-note")).toBeNull();
    fireEvent.press(screen.getByTestId("plans"));
    expect(screen.queryByTestId("plans")).toBeNull();
    expect(screen.queryByTestId("premium-note")).toBeNull();
  });
});
