import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import ProfileGridTile, { gridTileKind } from "../../components/Profile/ProfileGridTile";
import { FeedGridRow, FeedListRow } from "../../components/Home/FeedViewParts";
import { createFeedVisibilityStore } from "../../libs/feedVisibility";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1, absoluteFill: {} },
  View: "View", Text: "Text",
  Pressable: ({ children, ...props }: { children: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode) }) =>
    jest.requireActual("react").createElement("Pressable", props, typeof children === "function" ? children({ pressed: false }) : children),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/Home/FeedCard", () => ({
  resolveContentType: (item: UnifiedFeedItem) => item.postType === "video" ? "video" : item.postType === "feed-images" ? "image" : "other",
}));
const mockImage = jest.fn();
jest.mock("../../components/common/SmartImage", () => ({ source }: { source: { uri: string } }) => {
  mockImage(source.uri);
  return null;
});
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/page/PageKit", () => ({ useKitColors: () => ({ flat: true }) }));
jest.mock("../../libs/jsx/tone", () => ({ KeepDarkScope: "KeepDarkScope" }));
jest.mock("../../libs/format-count", () => ({ formatCount: String }));
jest.mock("../../components/common/BlurSafeImage", () => "BlurSafeImage");
jest.mock("../../components/common/LiveDot", () => ({}));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "system", isLight: true }) }));
const mockBuildUrls = jest.fn((paths: string[], width: number) => paths.map(path => path + "-" + width));
jest.mock("../../libs/misc", () => ({
  getAvatarUrl: () => "",
  buildFeedImageUrls: (paths: string[], width: number) => mockBuildUrls(paths, width),
  getImageUrl: (path: string, width: number) => path + "-" + width,
  resolveThumbnail: () => "",
}));
jest.mock("../../libs/gridCard", () => ({ mediaCardOf: () => null, textCardOf: () => null }));
jest.mock("../../libs/numbers.util", () => ({ resolveViewCount: () => 0, formatCompactNumber: String }));
jest.mock("../../libs/date.util", () => ({ formatShortAgo: () => "" }));
jest.mock("../../libs/live-status", () => ({}));
jest.mock("../../libs/visualActivity", () => ({ useFeedSurfaceActive: () => true }));
jest.mock("../../libs/articleTile", () => ({ articleReadMinutes: () => 1 }));
jest.mock("../../components/Profile/ArticleTile", () => ({ useProfileArticleTile: () => null }));
jest.mock("../../components/Profile/PostBackground", () => ({ usePostBgFor: () => null, SoftLightLayer: "Light" }));
jest.mock("../../components/Profile/PostBgPicker", () => ({ usePostBgHoldProps: () => ({}) }));
jest.mock("../../components/Profile/GridCardFace", () => ({}));
jest.mock("../../components/Profile/FormatMark", () => ({ FormatMark: "FormatMark" }));
jest.mock("../../components/Profile/GridDrag", () => ({
  useGridDrag: () => ({}), GridGrip: "GridGrip", GRIP_ROOM: 20,
}));
jest.mock("../../context/AuthContext", () => ({ useUser: () => null }));
jest.mock("../../hooks/useAppPrefs", () => ({ useAppPrefs: () => ({ matureWarning: false }) }));
jest.mock("../../config/storefront", () => ({ MATURE_CONTENT_ENABLED: true }));
const mockPoll = jest.fn((_token: number) => ({ poll: null, loading: false }));
const mockTranslate = jest.fn(() => ({ translatedTexts: {}, shouldShow: true }));
const mockEngagement = jest.fn(() => ({ likeCount: 0 }));
jest.mock("../../hooks/usePolls", () => ({ usePoll: (token: number) => mockPoll(token) }));
jest.mock("../../hooks/useTranslation", () => ({ useTranslation: () => mockTranslate() }));
jest.mock("../../libs/engagementCache", () => ({ useEngagement: () => mockEngagement() }));

beforeEach(() => { jest.clearAllMocks(); });

it("recycles photo, text and video cells without subscribing media to text-only work", () => {
  const onPress = jest.fn();
  const onHold = jest.fn();
  const draw = (item: UnifiedFeedItem) => (
    <ProfileGridTile item={item} onPress={onPress} onHold={onHold} index={2} tileWidth={132} isVisible ownerHold />
  );
  const photo: UnifiedFeedItem = { tokenId: 17, postType: "feed-images", imageUrl: "photo" };
  let tree!: ReactTestRenderer;
  act(() => { tree = create(draw(photo)); });
  const nodes = (type: string) => tree.root.findAll(node => String(node.type) === type);
  expect(nodes("GridGrip")).toHaveLength(1);
  act(() => { nodes("Pressable")[0].props.onPress(); nodes("Pressable")[0].props.onLongPress(); });
  expect(onPress).toHaveBeenCalledWith(photo, "photo", ["photo-132"]);
  expect(onHold).toHaveBeenCalledWith(photo);
  for (const hook of [mockPoll, mockTranslate, mockEngagement]) expect(hook).not.toHaveBeenCalled();
  act(() => tree.update(draw({ tokenId: 18, postType: "feed-simple", description: "hello" })));
  expect(mockPoll).toHaveBeenCalledWith(18);
  expect(nodes("Pressable")).toHaveLength(2);
  act(() => tree.update(draw({ tokenId: 19, postType: "video", thumbnailUrl: "thumb" })));
  expect(nodes("Pressable")).toHaveLength(1);
  for (const hook of [mockPoll, mockTranslate, mockEngagement]) expect(hook).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("keeps Home grid photos mounted while text visibility changes", () => {
  const store = createFeedVisibilityStore();
  const items: UnifiedFeedItem[] = [
    { tokenId: 10, postType: "feed-images", imageUrl: "left" },
    { tokenId: 11, postType: "feed-simple", description: "hello" },
    { tokenId: 12, postType: "feed-images", imageUrl: "right" },
  ];
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FeedGridRow store={store} rowKey="row" items={items} tileWidth={130} onOpen={jest.fn()} onHold={jest.fn()} />);
  });
  expect(mockTranslate).toHaveBeenCalledTimes(1);
  act(() => store.update(new Set(["row"]), "row"));
  act(() => store.update(new Set(), null));
  expect(mockTranslate).toHaveBeenCalledTimes(3);
  expect(mockImage.mock.calls).toEqual([["left-130"], ["right-130"]]);
  act(() => tree.unmount());
});

it("resolves only the visible Home list cover and opens the complete album", () => {
  const item: UnifiedFeedItem = { tokenId: 15, postType: "feed-images", imageUrls: ["one", "two", "three"] };
  const onOpen = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FeedListRow thumbnailWidth={390} item={item} onOpen={onOpen} onHold={jest.fn()} />);
  });
  expect(mockBuildUrls.mock.calls).toEqual([[["one"], 390]]);
  expect(mockImage).toHaveBeenCalledWith("one-390");
  act(() => tree.root.findAll(node => String(node.type) === "Pressable")[0].props.onPress());
  expect(onOpen).toHaveBeenCalledWith(item);
  act(() => tree.unmount());
});

it("never loads the picture of a post marked mature, on the profile grid or the Home list", () => {
  const item: UnifiedFeedItem = { tokenId: 16, postType: "feed-images", imageUrl: "photo", contentRating: "mature" };
  const trees: ReactTestRenderer[] = [];
  act(() => {
    trees.push(create(<ProfileGridTile item={item} onPress={jest.fn()} tileWidth={132} isVisible />));
    trees.push(create(<FeedListRow thumbnailWidth={390} item={item} onOpen={jest.fn()} onHold={jest.fn()} />));
  });
  for (const tree of trees) expect(tree.root.findAll(node => node.props.testID === "mature-tile-cover").length).toBeGreaterThan(0);
  expect(mockImage).not.toHaveBeenCalled();
  act(() => trees.forEach(tree => tree.unmount()));
});

it("marks legacy videos as videos even when the profile grid has only a poster and file metadata", () => {
  const row = { tokenId: 2, postType: null, imageUrl: "poster.jpg" };
  expect(gridTileKind({ ...row, videoUrl: "streams/video/2" } as never)).toBe("video");
  expect(gridTileKind({ ...row, videoExt: "mp4" } as never)).toBe("video");
  expect(gridTileKind(row as never)).toBe("photo");
  expect(gridTileKind({ ...row, postType: "feed-images", videoExt: "mp4" } as never)).toBe("photo");
});
