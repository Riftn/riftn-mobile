import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create } from "react-test-renderer";
import { useScrollerWall } from "../../components/Search/ScrollerWall";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", StyleSheet: { create: (s: unknown) => s } }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("../../components/Home/FeedCard", () => ({ resolveContentType: () => "post" }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/common/SmartImage", () => "SmartImage");
jest.mock("../../components/Home/MatureTileCover", () => ({ __esModule: true, default: "Cover", useMatureCovered: () => false }));
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/Feed/SkeletonBlock", () => "Skeleton");
jest.mock("../../components/Home/FeedViewParts", () => ({ faceOf: () => null }));
jest.mock("../../libs/jsx/tone", () => ({ KeepDarkScope: "KeepDarkScope" }));
jest.mock("../../services/nft.service", () => ({ getNFT: jest.fn() }));
jest.mock("../../libs/feedPostHost", () => ({ openPostInFeedHost: jest.fn() }));
jest.mock("../../libs/navPrefetch", () => ({ seedPostDetail: jest.fn(), warmRequest: jest.fn() }));
const mockFetch = jest.fn();
jest.mock("../../services/feed.unified.service", () => ({ getUnifiedFeed: (params: unknown) => mockFetch(params) }));

/** `total` posts, newest first, all by one person. Post 1 shows up again at the top of every later page. */
const serve = (total: number) => ({ page, limit }: { page: number; limit: number }) => {
  const from = (page - 1) * limit;
  const ids = Array.from({ length: Math.max(0, Math.min(limit, total - from)) }, (_, i) => from + i + 1);
  if (from > 0 && ids.length) ids[0] = 1;
  return Promise.resolve({ status: true, result: ids.map((id) => ({ tokenId: id, minter: "same" })), pagination: { hasMore: from + limit < total } });
};

async function open(cards: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let wall!: ReturnType<typeof useScrollerWall>;
  const Probe = () => { wall = useScrollerWall(true, "Funny", "all", cards); return null; };
  await act(async () => { create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>); });
  const settle = async () => {
    for (let i = 0; i < 4; i++) await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
  };
  await settle();
  return { get wall() { return wall; }, more: async () => { act(() => wall.loadMore()); await settle(); } };
}

beforeEach(() => mockFetch.mockReset());

it("reads a topic page by page, bigger as it goes, and shows a repeated post once", async () => {
  mockFetch.mockImplementation(serve(200));
  const topic = await open(true);
  expect(topic.wall.items).toHaveLength(20);
  await topic.more();
  await topic.more();
  expect(mockFetch.mock.calls.map(([asked]) => [asked.page, asked.limit])).toEqual([[1, 20], [2, 20], [2, 40]]);
  expect(topic.wall.items.map((item) => item.tokenId)).toEqual(
    Array.from({ length: 80 }, (_, i) => i + 1).filter((id) => id !== 21 && id !== 41));
});

it("stops at the last page", async () => {
  mockFetch.mockImplementation(serve(30));
  const topic = await open(true);
  await topic.more();
  await topic.more();
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

it("offers a retry when the topic could not be read", async () => {
  mockFetch.mockResolvedValue({ status: false });
  const topic = await open(true);
  expect(topic.wall.failed).toBe(true);
  expect(topic.wall.items).toHaveLength(0);
});
