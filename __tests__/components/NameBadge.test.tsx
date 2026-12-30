import React from "react";
import { render } from "@testing-library/react-native";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("../../components/common/BadgeArtwork", () => ({
  __esModule: true,
  default: () => require("react").createElement("Badge", { testID: "badge" }),
}));

jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", Platform: { OS: "ios", select: (o: any) => o.ios }, StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock("react-native-svg", () => ({ __esModule: true, default: "Svg", Path: "Path" }));
jest.mock("../../hooks/usePremiumStatus", () => ({ usePremiumLook: (address?: string | null) => (address === "0xpaid" ? "tick" : null) }));

import NameBadge from "../../components/common/NameBadge";

const draws = (user: any) => !!render(<NameBadge user={user} size={15} lineHeight={20} />).queryByTestId("badge");

describe("NameBadge", () => {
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
  it("draws the tick in place of the badge for a paying member", () => {
    const row = render(<NameBadge user={{ address: "0xpaid", badgeBalance: 50_000 }} size={15} />);
    expect(row.queryByTestId("premium-mark")).toBeTruthy();
    expect(row.queryByTestId("badge")).toBeNull();
  });
});
