import React from "react";
import { render } from "@testing-library/react-native";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("../../components/common/BadgeArtwork", () => ({
  __esModule: true,
  default: () => require("react").createElement("Badge", { testID: "badge" }),
}));

import UserBadge from "../../components/common/UserBadge";

const draws = (user: any) => !!render(<UserBadge user={user} size={15} lineHeight={20} />).queryByTestId("badge");

describe("UserBadge", () => {
  it("draws a badge from the balance on the row", () => {
    expect(draws({ username: "a", badgeBalance: 50_000 })).toBe(true);
  });
  it("keeps a locked tier the balance alone no longer earns", () => {
    expect(draws({ username: "a", badgeBalance: 900, badgeLock: { tier: "Crab", requirement: 800 } })).toBe(true);
  });
  it("draws nothing below the first tier or when the holder hides it", () => {
    expect(draws({ username: "a", badgeBalance: 0 })).toBe(false);
    expect(draws({ username: "a", badgeBalance: 50_000, hideBadgeAndBalance: true })).toBe(false);
  });
});
