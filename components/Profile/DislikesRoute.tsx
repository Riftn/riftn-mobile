import { MenuViewport } from "../Chat/MenuViewport";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../libs";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import ProfileEmptyState from "./ProfileEmptyState";
import { ProfilePostsLoading, ProfileTabError } from "./ProfileTabNote";
import { PaneAnimatedFlatList } from "./profilePaneScroll";
import { profileHeaderBleed } from "./profileHeaderBleed";
import ProfilePagingFooter from "./ProfilePagingFooter";
import { growingPage, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";
import { errorLine } from "../../libs/friendly-error";

interface DislikesRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
  onBeforeNavigate?: () => void;
  isOwnProfile?: boolean;
  /** Which reactions to list. The Likes tab reuses this route. */
  kind?: "likes" | "dislikes";
}

const PAGE_SIZE = 20;
const CINEMATIC_ROW = { paddingHorizontal: 8 };
const NO_ITEMS: UnifiedFeedItem[] = [];

/**
 * The profile Dislikes tab: posts this account disliked, newest first. They are
 * out of the owner's feeds; undoing the dislike here (tap the 👎 thumb) brings a
 * post back. The API answers 403 for someone else's dislikes unless they made
 * them public, which shows as the private state below.
 */
const DislikesRoute: React.FC<DislikesRouteProps> = ({ address, listRef, onScroll, listHeader, onBeforeNavigate, isOwnProfile, kind = "dislikes" }) => {
  const endpoint = kind === "likes" ? "/liked_posts" : "/disliked_posts";
  const { t } = useTranslation();
  const cinematicPhone = useCinematicPhone();
  const cinematic = cinematicPhone && !!listHeader;
  const [items, setItems] = useState<UnifiedFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pageRef = useRef(1);
  const endRef = useRef(false);
  const busyRef = useRef(false);

  const [isPrivate, setIsPrivate] = useState(false);

  const fetchPage = useCallback(async (page: number) => {
    if (!address) return;
    const ask = growingPage(page - 1, PAGE_SIZE);
    const res = await apiClient.get<{ result: any[]; pagination?: any }>(
      endpoint,
      { params: { address: address.toLowerCase(), page: ask.page + 1, limit: ask.limit } },
    );
    const mapped: UnifiedFeedItem[] = res?.result || [];
    if (page === 1) {
      setItems(mapped);
    } else {
      setItems((prev) => [...prev, ...mapped]);
    }
    if (mapped.length < ask.limit || !res?.pagination?.hasMore) {
      endRef.current = true;
    }
  }, [address, endpoint]);

  const load = useCallback(() => {
    if (!address) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    pageRef.current = 1;
    endRef.current = false;
    setIsPrivate(false);
    fetchPage(1)
      .catch((e: any) => {
        if (e?.status === 403 || e?.response?.status === 403) setIsPrivate(true);
        else setError(errorLine(e, t("common.failedToLoad")));
      })
      .finally(() => setLoading(false));
  }, [address, fetchPage]);

  useEffect(() => {
    load();
  }, [load]);

  const handleLoadMore = useCallback(async () => {
    if (busyRef.current || endRef.current || loading) return;
    busyRef.current = true;
    setLoadingMore(true);
    pageRef.current += 1;
    await fetchPage(pageRef.current).catch(() => { pageRef.current -= 1; });
    busyRef.current = false;
    setLoadingMore(false);
  }, [loading, fetchPage]);

  const keyExtractor = useCallback(
    (item: UnifiedFeedItem, idx: number) => `${item.tokenId ?? idx}`,
    [],
  );
  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(keyExtractor);

  const drawn = useAskAhead(items.length, handleLoadMore);

  // Held still between renders, so the rows are only redrawn when what they
  // show changes, not each time the profile around the list re-renders.
  const renderItem = useCallback(({ item, index }: { item: UnifiedFeedItem; index: number }) => {
    drawn(index);
    return (
      <View style={cinematic ? CINEMATIC_ROW : undefined}>
        <VisibleFeedCard
          cinematic={cinematic}
          item={item}
          store={visibilityStore}
          rowKey={keyExtractor(item, index)}
          onBeforeNavigate={onBeforeNavigate}
        />
      </View>
    );
  }, [cinematic, visibilityStore, keyExtractor, onBeforeNavigate, drawn]);
  const contentContainerStyle = useMemo(
    () => ({ paddingHorizontal: cinematic ? 0 : 16, paddingTop: cinematic ? 0 : 8 }),
    [cinematic],
  );

  const blank = loading || !!error || isPrivate;
  const emptyComponent = loading ? (
    <ProfilePostsLoading cinematic={cinematic} inset={cinematic ? 8 : 0} />
  ) : error ? (
    <ProfileTabError gutter={cinematic ? 0 : 16} message={error} onRetry={load} />
  ) : (
    <ProfileEmptyState gutter={cinematic ? 0 : 16}
      kind="posts"
      title={kind === "likes"
        ? (isPrivate ? t("profile.likesPrivateTitle") : t("profile.likesEmptyTitle"))
        : (isPrivate ? t("profile.dislikesPrivateTitle") : t("profile.dislikesEmptyTitle"))}
      subtitle={kind === "likes"
        ? (isPrivate ? t("profile.likesPrivateDesc") : isOwnProfile ? t("profile.likesEmptyOwn") : t("profile.likesEmptyOther"))
        : (isPrivate ? t("profile.dislikesPrivateDesc") : isOwnProfile ? t("profile.dislikesEmptyOwn") : t("profile.dislikesEmptyOther"))}
    />
  );

  return (
    <MenuViewport>
    <PaneAnimatedFlatList
      ref={listRef}
      data={blank ? NO_ITEMS : items}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={emptyComponent}
      ListHeaderComponentStyle={profileHeaderBleed(cinematic ? 0 : 16, cinematic ? 0 : 8)}
      contentContainerStyle={contentContainerStyle}
      windowSize={7}
      maxToRenderPerBatch={4}
      initialNumToRender={4}
      onScroll={onScroll}
      scrollEventThrottle={16}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      onEndReached={blank || !items.length || endRef.current ? undefined : handleLoadMore}
      onEndReachedThreshold={PAGE_LEAD}
      ListFooterComponent={<ProfilePagingFooter loading={loadingMore} />}
      showsVerticalScrollIndicator={false}
    />
    </MenuViewport>
  );
};

export default DislikesRoute;
