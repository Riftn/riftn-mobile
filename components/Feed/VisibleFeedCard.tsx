import React, { memo, useMemo } from "react";
import { createFeedVisibilityStore, useRowVisibility, type FeedVisibilityStore } from "../../libs/feedVisibility";
import FeedCard from "../Home/FeedCard";
import { useFeedCardVisibility } from "../../hooks/useFeedCardVisibility";

export function useVisibleFeedCards<T>(keyExtractor?: (item: T, index: number) => string) {
  const visibilityStore = useMemo(() => createFeedVisibilityStore(), []);
  const { viewabilityConfig, onViewableItemsChanged } = useFeedCardVisibility(
    keyExtractor as ((item: unknown, index: number) => string) | undefined,
    visibilityStore,
  );
  return { visibilityStore, viewabilityConfig, onViewableItemsChanged };
}

type Props = Omit<React.ComponentProps<typeof FeedCard>, "isVisible" | "isAutoplayActive"> & {
  store: FeedVisibilityStore;
  rowKey: string;
  allowAutoplay?: boolean;
};

// Subscribe at the card, so a viewability change never invalidates the
// list's renderItem, header, or unrelated rows.
export default memo(function VisibleFeedCard({ store, rowKey, allowAutoplay = true, ...props }: Props) {
  const { isVisible, isAutoplay } = useRowVisibility(store, rowKey);
  return <FeedCard {...props} isVisible={isVisible} isAutoplayActive={allowAutoplay && isAutoplay} />;
});
