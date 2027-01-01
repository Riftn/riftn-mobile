import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

let mockTick: unknown;
const mockWear = jest.fn();
const mockSet = jest.fn();
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ setQueryData: mockSet }) }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ address: "0xAB" }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock("../../hooks/usePremium", () => ({
  usePremium: () => ({
    me: { tick: mockTick },
    change: { isPending: false, mutate: (act: () => unknown, done: { onSuccess: () => void }) => { act(); done.onSuccess(); } },
  }),
}));
jest.mock("../../i18n/badge-tier-label", () => ({ useBadgeTierLabel: () => (tier: string) => tier }));
jest.mock("../../libs/badgeShowcase", () => ({ tierForBadgeImage: () => "Crab" }));
jest.mock("../../libs/misc", () => ({
  getBadgeUrl: () => 1, getProfileBadgeStyle: () => ({}), resolveBadgeBalance: () => 1, resolveBadgeLock: () => null, resolveBadgeUsername: () => "mira",
}));
jest.mock("../../services/premium.service", () => ({ wearPremiumMark: (look: string | null) => mockWear(look) }));
jest.mock("../../components/common/BadgeArtwork", () => ({ __esModule: true, default: "BadgeArtwork" }));
jest.mock("../../components/Premium/PremiumMark", () => ({ PremiumArt: "PremiumArt" }));
jest.mock("../../components/ui/Icon", () => ({ __esModule: true, default: "Icon" }));

import { NameBadgePicker } from "../../components/Premium/NameBadgePicker";

beforeEach(() => jest.clearAllMocks());

it("stays away from people who pay for no plan", () => {
  mockTick = null;
  render(<NameBadgePicker />);
  expect(screen.queryByTestId("name-badge-picker")).toBeNull();
});

it("lets a member with no animal badge wear nothing", () => {
  mockTick = { worn: true, canPick: false };
  render(<NameBadgePicker />);
  expect(screen.getByText("premiumPlan.noMark")).toBeTruthy();
  fireEvent.press(screen.getByTestId("name-badge-animal"));
  expect(mockWear).toHaveBeenCalledWith(null);
  expect(mockSet).toHaveBeenCalledWith(["premium-status", "0xab"], null);
});

it("offers the animal badge, the tick or the crown to someone with all three", () => {
  mockTick = { worn: false, canPick: true };
  render(<NameBadgePicker />);
  expect(screen.getByText("Crab")).toBeTruthy();
  fireEvent.press(screen.getByTestId("name-badge-tick"));
  expect(mockWear).toHaveBeenCalledWith("tick");
  fireEvent.press(screen.getByTestId("name-badge-crown"));
  expect(mockWear).toHaveBeenCalledWith("crown");
  expect(mockSet).toHaveBeenCalledWith(["premium-status", "0xab"], "crown");
});
