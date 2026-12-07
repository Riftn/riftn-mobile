import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import ProfileGridTile from "../../components/Profile/ProfileGridTile";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
  View: "View", Pressable: "Pressable", Text: "Text",
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/Home/FeedCard", () => ({
  resolveContentType: (item: UnifiedFeedItem) => item.postType === "video" ? "video" : "other",
}));
jest.mock("../../components/common/SmartImage", () => "SmartImage");
jest.mock("../../components/common/BlurSafeImage", () => "BlurSafeImage");
jest.mock("../../components/common/LiveDot", () => ({}));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "system", isLight: true }) }));
jest.mock("../../libs/misc", () => ({
  getImageUrl: (path: string, width: number) => path + "-" + width,
  resolveThumbnail: () => "",
}));
jest.mock("../../libs/gridCard", () => ({ mediaCardOf: () => null, textCardOf: () => null }));
jest.mock("../../libs/numbers.util", () => ({ resolveViewCount: () => 0, formatCompactNumber: String }));
jest.mock("../../libs/date.util", () => ({}));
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
const mockPoll = jest.fn((_token: number) => ({ poll: null, loading: false }));
const mockTranslate = jest.fn(() => ({ translatedTexts: {}, shouldShow: true }));
const mockEngagement = jest.fn(() => ({ likeCount: 0 }));
jest.mock("../../hooks/usePolls", () => ({ usePoll: (token: number) => mockPoll(token) }));
jest.mock("../../hooks/useTranslation", () => ({ useTranslation: () => mockTranslate() }));
jest.mock("../../libs/engagementCache", () => ({ useEngagement: () => mockEngagement() }));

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
