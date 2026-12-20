import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import VisibleFeedCard, { useVisibleFeedCards } from "../../components/Feed/VisibleFeedCard";
import ProfilePagingFooter from "../../components/Profile/ProfilePagingFooter";
import { ActivityIndicator, View } from "react-native";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", ActivityIndicator: "ActivityIndicator" }));
jest.mock("../../services/viewSource.service", () => ({ queueReach: jest.fn() }));
jest.mock("../../services/feed.unified.service", () => ({
  isVideoItem: (item: UnifiedFeedItem) => item.postType === "video",
  isLiveItem: () => false,
}));
const mockDraw = jest.fn();
jest.mock("../../components/Home/FeedCard", () => (props: any) => {
  mockDraw(props.item.id, props.isVisible, props.isAutoplayActive);
  return null;
});

it.each([80, 96])("keeps the same %i point footer before, during and after a page request", (inset) => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProfilePagingFooter loading={false} inset={inset} />); });
  for (const loading of [false, true, false]) {
    act(() => { tree.update(<ProfilePagingFooter loading={loading} inset={inset} />); });
    expect(tree.root.findAllByType(View)[0].props.style.height).toBe(inset);
    expect(tree.root.findAllByType(ActivityIndicator)).toHaveLength(loading ? 1 : 0);
  }
  act(() => { tree.unmount(); });
});

it("updates just the two affected profile cards in a 30-row window, without rendering the parent", () => {
  const items: UnifiedFeedItem[] = Array.from({ length: 30 }, (_, index) => ({
    id: "post-" + index, postType: "video",
  }));
  const parentDraw = jest.fn();
  let view!: (index: number, previous?: number) => void;
  function ProfileList() {
    parentDraw();
    const { visibilityStore, onViewableItemsChanged, viewabilityConfig } = useVisibleFeedCards((item: UnifiedFeedItem) => item.id!);
    expect(viewabilityConfig.minimumViewTime).toBe(250);
    const token = (index: number, isViewable: boolean) => ({
      index, item: items[index], isViewable, key: items[index].id!,
    });
    view = (index, previous) => {
      const next = token(index, true);
      onViewableItemsChanged({
        viewableItems: [next],
        changed: previous === undefined ? [next] : [token(previous, false), next],
      });
    };
    return <>{items.map((item, i) => (
      <VisibleFeedCard key={item.id} rowKey={item.id!} item={item} store={visibilityStore} allowAutoplay={i !== 9} />
    ))}</>;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ProfileList />); });
  expect(mockDraw).toHaveBeenCalledTimes(30);
  act(() => view(7));
  expect(mockDraw).toHaveBeenLastCalledWith("post-7", true, true);
  mockDraw.mockClear();
  act(() => view(8, 7));
  expect(mockDraw).toHaveBeenCalledTimes(2);
  expect(mockDraw).toHaveBeenCalledWith("post-7", false, false);
  expect(mockDraw).toHaveBeenCalledWith("post-8", true, true);
  mockDraw.mockClear();
  act(() => view(8));
  expect(mockDraw).not.toHaveBeenCalled();
  act(() => view(9, 8));
  expect(mockDraw).toHaveBeenCalledWith("post-9", true, false);
  expect(parentDraw).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
