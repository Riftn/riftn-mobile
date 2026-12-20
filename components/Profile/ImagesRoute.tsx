import React, { useCallback, useMemo, useRef } from "react";
import { View, type FlatList, ActivityIndicator, Pressable, Text, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import ProfileImageGrid from "./ProfileImageGrid";
import { getUnifiedFeed, type FeedRange, type FeedSortBy, type UnifiedFeedItem, type UnifiedFeedParams } from "../../services/feed.unified.service";
import { profileEventNumber } from "../../libs/profileEvent";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import ProfileEmptyState from "./ProfileEmptyState";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useUser } from "../../context/AuthContext";
import { TAB_LIST_FRESH_MS } from "../../libs/tab-list-cache";
import { createFeedPageReader } from "../../libs/feed-pages";
import { isPostDeletedSync, useDeletedPostsVersion } from "../../libs/deleted-posts-store";
import { PaneAnimatedScrollView } from "./profilePaneScroll";

// Match the image viewer, which derives its next page from the initial count.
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
  const { data, isLoading, isError, hasNextPage, fetchNextPage, refetch } = useInfiniteQuery({
    queryKey: ["profile-images", viewer, feedParams],
    enabled: !!address,
    staleTime: TAB_LIST_FRESH_MS,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => getUnifiedFeed({
      ...feedParams, status: "all", page: pageParam, limit: PAGE_SIZE,
    }),
    getNextPageParam: (last, _, page) =>
      last.pagination.hasMore && last.result.length ? page + 1 : undefined,
  });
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

  if (isLoading) {
    return (
      <PaneAnimatedScrollView scrollEnabled={scrollEnabled} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40 }}>
          <ActivityIndicator color="#fff" />
        </View>
      </PaneAnimatedScrollView>
    );
  }

  if (isError && !images.length) {
    return (
      <PaneAnimatedScrollView scrollEnabled={scrollEnabled} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 40, paddingHorizontal: 24, gap: 12 }}>
          <Icon name="WifiOff" size={48} color="#808089" />
          <Text style={{ color: "#A6A9AC", fontSize: 14, textAlign: "center" }}>{t("common.failedToLoad")}</Text>
          <Pressable
            onPress={() => void refetch()}
            hitSlop={8}
            style={{ height: 40, borderWidth: 1, borderColor: "rgba(255,255,255,0.30)", borderRadius: 12, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "500" }}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      </PaneAnimatedScrollView>
    );
  }

  if (images.length === 0) {
    return (
      <PaneAnimatedScrollView scrollEnabled={scrollEnabled} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <ProfileEmptyState
          kind="images"
          title={t("profile.noImages")}
          subtitle={t("profile.noImagesSub")}
        />
      </PaneAnimatedScrollView>
    );
  }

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
    />
  );
};

export default React.memo(ImagesRoute);
