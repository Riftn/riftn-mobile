import React, { useCallback, useMemo, useRef } from "react";
import { type FlatList, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { useTranslation } from "react-i18next";
import ProfileImageGrid from "./ProfileImageGrid";
import { getUnifiedFeed, type FeedRange, type FeedSortBy, type UnifiedFeedItem, type UnifiedFeedParams } from "../../services/feed.unified.service";
import { profileEventNumber } from "../../libs/profileEvent";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import ProfileEmptyState from "./ProfileEmptyState";
import { ProfileTabError } from "./ProfileTabNote";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRefreshOnReturn } from "../../hooks/useRefreshOnReturn";
import { useUser } from "../../context/AuthContext";
import { TAB_LIST_FRESH_MS } from "../../libs/tab-list-cache";
import { createFeedPageReader } from "../../libs/feed-pages";
import { isPostDeletedSync, useDeletedPostsVersion } from "../../libs/deleted-posts-store";
import { growingPage, MOST_TILES } from "../../libs/pageLead";

// Match the image viewer, which derives its next page from the initial count
// (bigger later pages are still whole pages of these).
const PAGE_SIZE = 20;

interface ImagesRouteProps {
  listRef?: React.RefObject<FlatList<any> | null>;
  onBeforeNavigate?: () => void;
  onBeforeImagePress?: () => void;
  scrollEnabled?: boolean;
  /** Channel toolbar state, threaded to the API rather than applied on screen. */
  sortBy?: FeedSortBy;
  sortOrder?: "asc" | "desc";
  search?: string;
  category?: string;
  range?: FeedRange;
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
  address?: string;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
}

const ImagesRoute: React.FC<ImagesRouteProps> = ({
  address,
  listRef,
  onBeforeNavigate,
  onBeforeImagePress,
  scrollEnabled = true,
  onScroll,
  listHeader,
  sortBy,
  sortOrder,
  search,
  category,
  range,
  isPPV,
  hasBounty,
  isLocked,
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const user = useUser();
  const viewer = user?.walletAddress || user?.address || null;
  const feedParams = useMemo<UnifiedFeedParams>(() => ({
    minter: address,
    postType: "feed-images",
    sortBy: sortBy ?? "createdAt",
    sortOrder: sortOrder ?? "desc",
    search: search || undefined,
    category: category || undefined,
    range,
    isPPV: isPPV || undefined,
    hasBounty: hasBounty || undefined,
    isLocked: isLocked || undefined,
  }), [address, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked]);
  // Keep paging inside this pane so appending a page doesn't re-render the
  // surrounding profile or any other tab. Each filter owns its pages.
  const { data, dataUpdatedAt, isLoading, isLoadingError, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ["profile-images", viewer, feedParams],
    enabled: !!address,
    staleTime: TAB_LIST_FRESH_MS,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const ask = growingPage(pageParam - 1, PAGE_SIZE, MOST_TILES);
      return getUnifiedFeed({ ...feedParams, status: "all", page: ask.page + 1, limit: ask.limit });
    },
    getNextPageParam: (last, _, page) =>
      last.pagination.hasMore && last.result.length ? page + 1 : undefined,
  });
  // Deep in the photos the reader keeps their place.
  useRefreshOnReturn(() => dataUpdatedAt, () => { if ((data?.pages.length ?? 0) <= 1) void refetch(); });
  const deletedVersion = useDeletedPostsVersion();
  // A deletion invalidates earlier pages too. Otherwise visit just the new page.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const readPages = useMemo(() => createFeedPageReader<UnifiedFeedItem>(isPostDeletedSync), [deletedVersion]);
  const images = useMemo(() => readPages(data?.pages ?? []), [readPages, data]);
  const latest = useRef(images);
  latest.current = images;
  const handleImagePress = useCallback((index: number) => {
    onBeforeImagePress?.();
    const eventNumber = profileEventNumber(latest.current[index]);
    if (eventNumber) {
      navigation.navigate(ScreenNames.Events, { eventNumber, fromProfile: true });
      return;
    }
    navigation.navigate(ScreenNames.ImageFeed, {
      initialIndex: index,
      initialItems: latest.current,
      feedParams,
    });
  }, [navigation, onBeforeImagePress, feedParams]);

  const handleLoadMore = useCallback(() => {
    // Several end events during one fling share the pending request.
    if (hasNextPage) void fetchNextPage({ cancelRefetch: false });
  }, [hasNextPage, fetchNextPage]);

  const emptyComponent = isLoadingError ? (
    <ProfileTabError art="images" onRetry={() => void refetch()} />
  ) : (
    <ProfileEmptyState kind="images" title={t("profile.noImages")} />
  );

  return (
    <ProfileImageGrid
      listRef={listRef}
      images={images}
      onImagePress={handleImagePress}
      onBeforeNavigate={onBeforeNavigate}
      scrollEnabled={scrollEnabled}
      onScroll={onScroll}
      onEndReached={handleLoadMore}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={emptyComponent}
      loading={isLoading}
    />
  );
};

export default React.memo(ImagesRoute);
