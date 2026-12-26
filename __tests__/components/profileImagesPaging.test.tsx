import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import ImagesRoute from "../../components/Profile/ImagesRoute";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", ActivityIndicator: "Spinner", Pressable: "Pressable", Text: "Text" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/Profile/ProfileTabNote", () => ({ ProfileTabError: "TabError" }));
jest.mock("../../components/Profile/ProfileImageGrid", () => "Grid");
jest.mock("../../components/Profile/ProfileEmptyState", () => "Empty");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ walletAddress: "reader" }) }));
jest.mock("../../libs/deleted-posts-store", () => ({ isPostDeletedSync: () => false, useDeletedPostsVersion: () => 0 }));
jest.mock("../../navigation/ScreenNames", () => ({ ScreenNames: { ImageFeed: "viewer", Events: "events" } }));
jest.mock("../../config/storefront", () => ({ DIGITAL_PURCHASES_ENABLED: true }));
const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({ NavigationContext: require("react").createContext(undefined), useNavigation: () => ({ navigate: mockNavigate }) }));
const mockFetch = jest.fn();
jest.mock("../../services/feed.unified.service", () => ({ getUnifiedFeed: (params: unknown) => mockFetch(params) }));

it("appends one page per fling, deduplicates overlap and opens accessible events before the image viewer", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const close = jest.fn();
  const page = (ids: number[], hasMore: boolean) => ({
    result: ids.map(tokenId => ({
      tokenId, postType: "feed-images",
      description: tokenId === 3 ? "" : "https://riftn.com/app/events/42", isLocked: tokenId === 2,
    })), pagination: { hasMore },
  });
  mockFetch.mockResolvedValueOnce(page([1, 2], true)).mockResolvedValueOnce(page([2, 3], false));
  const pane = (
    <QueryClientProvider client={client}>
      <ImagesRoute address="creator" sortBy="likes" search="sea" onBeforeImagePress={close} />
    </QueryClientProvider>
  );
  let tree!: ReactTestRenderer;
  const grid = () => tree.root.findAll(node => String(node.type) === "Grid")[0]?.props;
  const waitForRows = async (n: number) => {
    for (let i = 0; i < 100 && grid()?.images.length !== n; i++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
    }
    expect(grid()?.images).toHaveLength(n);
  };
  await act(async () => { tree = create(pane); });
  await waitForRows(2);
  act(() => { grid().onEndReached(); grid().onEndReached(); });
  await waitForRows(3);
  expect(mockFetch).toHaveBeenNthCalledWith(2, expect.objectContaining({
    minter: "creator", search: "sea", sortBy: "likes", page: 2, limit: 20,
  }));
  act(() => { grid().onEndReached(); grid().onImagePress(2); });
  expect(close).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith("viewer", expect.objectContaining({
    initialIndex: 2, initialItems: grid().images, feedParams: expect.objectContaining({ search: "sea", sortBy: "likes" }),
  }));
  act(() => grid().onImagePress(1));
  expect(mockNavigate).toHaveBeenLastCalledWith("viewer", expect.objectContaining({ initialIndex: 1 }));
  act(() => grid().onImagePress(0));
  expect(mockNavigate).toHaveBeenLastCalledWith("events", { eventNumber: "42", fromProfile: true });
  expect(mockNavigate).toHaveBeenCalledTimes(3);
  expect(close).toHaveBeenCalledTimes(3);
  act(() => tree.unmount());
  await act(async () => { tree = create(pane); });
  expect(grid().images.map((item: any) => item.tokenId)).toEqual([1, 2, 3]);
  expect(mockFetch).toHaveBeenCalledTimes(2);
  act(() => tree.unmount());
  client.clear();
});
