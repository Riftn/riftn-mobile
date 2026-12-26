import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import CompactVideoInfiniteList from "../../components/Home/CompactVideoInfiniteList";
import { PaneAnimatedFlatList } from "../../components/Profile/profilePaneScroll";
import { getUserLiveVideos, getUserVideos } from "../../services/user.service";

jest.mock('../../components/ui/LoadErrorState', () => ({ __esModule: true, default: () => null }));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", ActivityIndicator: "Spinner" }));
jest.mock("../../hooks/useRefreshOnReturn", () => ({ useRefreshOnReturn: jest.fn() }));
jest.mock("react-native-reanimated", () => ({}));
jest.mock("../../services/user.service", () => ({ getUserLiveVideos: jest.fn(), getUserVideos: jest.fn() }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../hooks/useUprightWindow", () => ({ useUprightWindow: () => ({ width: 390 }) }));
jest.mock("../../hooks/useAskAhead", () => ({ useAskAhead: jest.fn() }));
jest.mock("../../libs/feedVisibility", () => ({}));
jest.mock("../../components/Profile/profilePaneScroll", () => ({ PaneAnimatedFlatList: "List" }));
jest.mock("../../components/Feed/DeHubRefreshControl", () => ({ DeHubRefreshControl: "Refresh", DeHubRefreshMark: "Mark" }));
jest.mock("../../components/Feed/VisibleFeedCard", () => ({ useVisibleFeedCards: () => ({}) }));
jest.mock("../../components/Feed/FeedCardSkeleton", () => "Skeleton");
jest.mock("../../components/Home/CompactVideoCard", () => "Card");
jest.mock("../../components/Home/CompactVideoCardSkeleton", () => "Skeleton");
jest.mock("../../components/Home/FeedCard", () => "Feed");
jest.mock("../../components/Profile/ProfileEmptyState", () => "Empty");
jest.mock("../../context/RouteBusyContext", () => ({ RouteBusyMark: "Busy" }));

it("rechecks Live on return and replaces cached rows with the current creator list", async () => {
  const replay = { tokenId: 4, stream: { status: "ENDED" } };
  const live = { tokenId: 7, stream: { status: "LIVE" } };
  const read = getUserLiveVideos as jest.Mock;
  for (const rows of [[replay], [live, replay], []]) {
    read.mockResolvedValueOnce({ result: rows });
    let tab!: ReactTestRenderer;
    await act(async () => {
      tab = create(<CompactVideoInfiniteList address="creator" variant="live" />);
    });
    expect(tab.root.findByType(PaneAnimatedFlatList).props.data).toEqual(rows);
    await act(async () => tab.unmount());
  }
  expect(read).toHaveBeenCalledTimes(3);
  expect(read).toHaveBeenLastCalledWith("creator", { page: 0, unit: 40 });
});

it("still reuses a fresh Videos tab", async () => {
  const read = getUserVideos as jest.Mock;
  read.mockResolvedValue({ result: [{ tokenId: 8 }] });
  for (let i = 0; i < 2; i++) {
    let tab!: ReactTestRenderer;
    await act(async () => {
      tab = create(<CompactVideoInfiniteList address="creator" variant="videos" />);
    });
    expect(tab.root.findByType(PaneAnimatedFlatList).props.data).toEqual([{ tokenId: 8 }]);
    await act(async () => tab.unmount());
  }
  expect(read).toHaveBeenCalledTimes(1);
});
