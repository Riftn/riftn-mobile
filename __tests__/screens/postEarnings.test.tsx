import React from "react";
import { Pressable } from "react-native";
import PostStatsSection, { canReadCreatorEarnings } from "../../components/Post/stats/PostStatsSection";

// Render only the creator's read-only tab with synthetic stats.
const { act, create } = require("react-test-renderer");
const mockStats = {
  reach: { people: 10 }, engagement: {}, watching: {}, money: { topSupporters: [] },
  hourly: { signedIn: [], signedOut: [] }, devices: {}, postedAt: "2025-01-01",
  daily: { days: ["2025-01-01"], tips: [13] },
  earnings: {
    supply: 10, payers: 2,
    daily: { tips: [100, 1, 2, 3, 4, 5, 6, 7], fees: [2], holders: [3] },
    moves: Array.from({ length: 6 }, (_, i) => ({ kind: "ad", amount: i + 1, at: new Date().toISOString() })),
  },
};

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable" }));
jest.mock("expo-image", () => ({}));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../config/storefront", () => ({ DIGITAL_PURCHASES_ENABLED: false }));
jest.mock("../../components/Post/stats/PostStatsSheet", () => ({ usePostStats: () => ({ data: mockStats }) }));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => ({}) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
jest.mock("../../components/Post/stats/StatsParts", () => ({
  StatsCard: "Card", TileGrid: "Grid", StatTile: "Tile", fmt: String, s: {},
}));
jest.mock("../../components/common/TokenAmount", () => ({ CoinAmount: "CoinAmount" }));
jest.mock("../../components/Post/stats/ReachSources", () => ({}));
jest.mock("../../components/Post/stats/AudienceWeeks", () => ({}));
jest.mock("../../components/charts/TrendChart", () => ({ ChartChange: "Change" }));
jest.mock("../../components/common/PageContentSkeleton", () => "PageContentSkeleton");
jest.mock("../../components/common/Avatar", () => ({}));
jest.mock("../../components/common/PersonAvatar", () => ({}));
jest.mock("../../components/common/SmartImage", () => "SmartImage");
jest.mock("../../libs/cdnImage", () => ({}));
jest.mock("../../services/post-stats.service", () => ({}));
jest.mock("../../libs/misc", () => ({}));
jest.mock("../../libs/reactions", () => ({}));
jest.mock("../../libs/token-label", () => ({}));
jest.mock("../../libs/person-name", () => ({ personName: () => "" }));
jest.mock("../../i18n/post-timestamp", () => ({ formatPostDate: () => "Today" }));

it("requires the current creator and a resolved post on iOS", () => {
  expect(canReadCreatorEarnings("Creator", "creator", false)).toBe(true);
  expect(canReadCreatorEarnings("viewer", "creator", false)).toBe(false);
  expect(canReadCreatorEarnings("", "", false)).toBe(false);
  expect(canReadCreatorEarnings("creator", "creator", true)).toBe(false);
  let tree: any;
  act(() => { tree = create(<PostStatsSection tokenId="1" part="earnings" />); });
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});

it("shows the selected range, deductions and expandable moves with purchases off", () => {
  let tree: any;
  act(() => { tree = create(<PostStatsSection tokenId="1" part="earnings" range="7" canReadEarnings />); });
  const amounts = tree.root.findAllByType("CoinAmount").map((node: any) => node.props.amount);
  expect(amounts).toEqual(["28", "23", "2.8", "23"]);
  const moves = () => JSON.stringify(tree.toJSON()).match(/postStats.moveAd/g)?.length;
  const toggle = () => tree.root.findByType(Pressable).props.onPress();
  expect(moves()).toBe(5);
  act(toggle);
  expect(moves()).toBe(6);
  act(toggle);
  expect(moves()).toBe(5);
  act(() => tree.unmount());
});

it("shows range tips for legacy stats without duplicating the dashboard", () => {
  const legacy = { ...mockStats, earnings: null };
  const sheet = require("../../components/Post/stats/PostStatsSheet");
  const stats = jest.spyOn(sheet, "usePostStats").mockReturnValue({ data: legacy });
  let tree: any;
  act(() => { tree = create(<PostStatsSection tokenId="1" part="earnings" range="7" canReadEarnings />); });
  expect(tree.root.findByType("Tile").props.value).toBe("13");
  expect(tree.root.findAllByType("CoinAmount")).toHaveLength(0);
  act(() => tree.unmount());
  stats.mockRestore();
});
