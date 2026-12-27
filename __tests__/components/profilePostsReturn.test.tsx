import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import PostsRoute from "../../components/Profile/PostsRoute";
import { PaneAnimatedFlashList } from "../../components/Profile/profilePaneFlashList";
import { getUnifiedFeed } from "../../services/feed.unified.service";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", useWindowDimensions: () => ({ height: 844 }) }));
jest.mock("../../hooks/useRefreshOnReturn", () => ({ useRefreshOnReturn: jest.fn() }));
jest.mock("react-native-reanimated", () => ({}));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({}) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/Chat/MenuViewport", () => ({ MenuViewport: "Menu" }));
jest.mock("../../components/Feed/DeHubRefreshControl", () => ({ DeHubRefreshControl: "Refresh", DeHubRefreshMark: "Mark" }));
jest.mock("../../components/UserProfile/UserReplyCard", () => "Reply");
jest.mock("../../services/feed.unified.service", () => ({ getUnifiedFeed: jest.fn() }));
jest.mock("../../services/user.service", () => ({ getUserReplies: async () => ({ result: { items: [] } }) }));
jest.mock("../../libs/replyPostDisplay", () => ({ warmInitialReplyPosts: jest.fn() }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => null }));
jest.mock("../../theme", () => ({ theme: { colors: {} } }));
jest.mock("../../components/Feed/VisibleFeedCard", () => ({ useVisibleFeedCards: () => ({}) }));
jest.mock("../../hooks/useCinematicPhone", () => ({ useCinematicPhone: () => false }));
jest.mock("../../navigation/tabBarPageEnd", () => ({}));
jest.mock("../../navigation/ScreenNames", () => ({}));
jest.mock("../../components/Profile/ProfileEmptyState", () => "Empty");
jest.mock("../../components/Profile/ProfileTabNote", () => ({ ProfilePostsLoading: "Busy", ProfileTabError: "Error" }));
jest.mock("../../components/Profile/ProfileGridTile", () => ({}));
jest.mock("../../components/Profile/PostBgPicker", () => ({}));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../libs/deleted-posts-store", () => ({ isPostDeletedSync: () => false, useDeletedPostsVersion: () => 0 }));
jest.mock("../../hooks/useFeedScrollLifecycle", () => ({ useFeedScrollLifecycle: () => ({}) }));
jest.mock("../../libs/profileFeedOrigin", () => ({
  ProfileFeedOriginContext: require("react").createContext(null), useProvidedProfileFeed: () => null,
}));
jest.mock("../../components/Profile/profilePaneFlashList", () => ({ PaneAnimatedFlashList: "List" }));
jest.mock("../../components/Home/FeedCard", () => ({}));
jest.mock("../../components/Profile/profileHeaderBleed", () => ({ profileHeaderBleed: () => ({}) }));
jest.mock("../../components/Profile/ProfilePagingFooter", () => "Footer");

afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

it("expires Posts from the last fetch even when revisited every 40 seconds", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1000);
  const read = getUnifiedFeed as jest.Mock;
  const old = { tokenId: 1, createdAt: "2025-01-01" };
  const latest = { tokenId: 2, createdAt: "2025-01-02" };
  read.mockResolvedValueOnce({ result: [old] }).mockResolvedValueOnce({ result: [latest, old] });
  for (const [elapsed, expected] of [[0, [1]], [40_000, [1]], [80_000, [2, 1]]] as const) {
    clock.mockReturnValue(1000 + elapsed);
    let tab!: ReactTestRenderer;
    await act(async () => { tab = create(<PostsRoute address="creator" />); });
    const list = tab.root.findByType(PaneAnimatedFlashList);
    expect(list.props.data.map((row: any) => row.item.tokenId)).toEqual(expected);
    await act(async () => tab.unmount());
  }
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ minter: "creator", postType: "feed-simple", status: "all", page: 1 }));
});

it("keeps the last page offline and retries on the next visit", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1000);
  const read = getUnifiedFeed as jest.Mock;
  const old = { tokenId: 1, createdAt: "2025-01-01" };
  const latest = { tokenId: 2, createdAt: "2025-01-02" };
  read.mockResolvedValueOnce({ result: [old] }).mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ result: [latest] });
  for (const [time, expected] of [[1000, 1], [70000, 1], [71000, 2]]) {
    clock.mockReturnValue(time);
    let tab!: ReactTestRenderer;
    await act(async () => { tab = create(<PostsRoute address="offline-creator" />); });
    const list = tab.root.findByType(PaneAnimatedFlashList);
    expect(list.props.data[0].item.tokenId).toBe(expected);
    await act(async () => list.props.onEndReached());
    await act(async () => tab.unmount());
  }
  expect(read).toHaveBeenCalledTimes(3);
});
