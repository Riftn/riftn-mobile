import { MenuViewport } from "../Chat/MenuViewport";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  ListRenderItemInfo,
  Pressable,
  View,
  Text,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { getMyPosts, getLikedPosts, getSavedPosts, getUnlockedPosts, getWatchHistory } from "../../services/user.service";
import { getFolderItems } from "../../services/bookmark.service";
import { GetNFTsResponse, GetNFTsResult } from "../../services/nft.service";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import LoadErrorState from "../ui/LoadErrorState";
import { PageEmpty } from "../page/PageKit";
import useCinematicPhone from "../../hooks/useCinematicPhone";
import { growingPage, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";

type PostVariant = "myPosts" | "liked" | "saved" | "unlocked" | "watched" | "folder";

interface PostsInfiniteListProps {
  variant: PostVariant;
  pageSize?: number;
  bottomPadding?: number;
  folderId?: string | number;
  postOrder?: "oldest" | "newest";
  /** Narrows what is shown without refetching (search, type chips). */
  filter?: (item: GetNFTsResult) => boolean;
  /** Reorders what is shown without refetching. */
  sort?: (a: GetNFTsResult, b: GetNFTsResult) => number;
  /** Shown instead of the usual empty state when a filter leaves nothing. */
  filteredEmptyMessage?: string;
  /** Tells the page whether the list has nothing at all, so it can put its search away. */
  onNothing?: (nothing: boolean) => void;
}

interface PostItem extends GetNFTsResult {}

const DEFAULT_PAGE_SIZE = 20;
const FOOTER_HEIGHT = 56;
// A filter can leave a page with less than a screen of posts, and a list that
// cannot scroll never asks for more. Keep loading until this many match.
const MIN_FILTERED_ROWS = 6;
// One function for every card: a new one per row render broke the card's
// memo, so each row coming into view redrew every card in the window.
const ignoreCategory = () => {};

const PostsInfiniteList: React.FC<PostsInfiniteListProps> = ({
  variant,
  pageSize = DEFAULT_PAGE_SIZE,
  bottomPadding = 0,
  folderId,
  postOrder,
  filter,
  sort,
  filteredEmptyMessage,
  onNothing,
}) => {
  const { t } = useTranslation();
  // Immersive posts run edge to edge here like on Home and profiles.
  const cinematic = useCinematicPhone();
  const [items, setItems] = useState<PostItem[]>([]);
  const [page, setPage] = useState(0);
  // What the last page to land said, before the list is drawn with it. Asking
  // from the drawn state could bring the same page twice.
  const landed = useRef({ page: 0, more: true });
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // A failed first page used to be swallowed by a console.warn, leaving items
  // empty — so a network error rendered "No posts yet", telling the user their
  // library was empty when the request had actually failed.
  const [error, setError] = useState(false);
  // A failed later page. Stops onEndReached from retrying on its own and puts
  // a Retry row in the footer instead of a spinner that never resolves.
  const [pageError, setPageError] = useState(false);
  const loadingRef = useRef(false);

  const shownItems = useMemo(() => {
    let out = filter ? items.filter(filter) : items;
    if (sort) out = [...out].sort(sort);
    return out;
  }, [items, filter, sort]);

  const fetcher = useCallback(
    (opts: { page: number; unit: number }): Promise<GetNFTsResponse> => {
      switch (variant) {
        case "liked":
          return getLikedPosts(opts);
        case "saved":
          return getSavedPosts(postOrder ? { ...opts, postOrder } : opts);
        case "unlocked":
          return getUnlockedPosts(opts);
        case "watched":
          return getWatchHistory(opts);
        case "folder":
          if (folderId == null) throw new Error("Folder ID required");
          return getFolderItems(folderId, { page: opts.page + 1, limit: opts.unit });
        case "myPosts":
        default:
          return getMyPosts(opts);
      }
    },
    [variant, folderId, postOrder]
  );

  const loadPage = useCallback(
    async (targetPage: number, replace = false) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      setPageError(false);
      if (targetPage === 0 && !replace) setLoading(true);
      try {
        const ask = growingPage(targetPage, pageSize);
        const res = await fetcher({ page: ask.page, unit: ask.limit });
        const newItems = res?.result || [];
        // Check hasMore from response or fallback to length check
        const responseHasMore = (res as any)?.hasMore;
        const more = responseHasMore ?? newItems.length === ask.limit;
        landed.current = { page: targetPage, more };
        setHasMore(more);
        setItems((prev) => (replace ? newItems : [...prev, ...newItems]));
        setPage(targetPage);
        setError(false);
      } catch (e) {
        console.warn("[PostsInfiniteList] loadPage error", e);
        // Only surface the error UI when there is nothing to show. A failed
        // page 2 keeps the already-rendered posts on screen and offers a
        // Retry row in the footer.
        if (targetPage === 0) setError(true);
        else setPageError(true);
      } finally {
        loadingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pageSize, fetcher]
  );

  useEffect(() => {
    loadPage(0, true);
  }, [loadPage]);

  // No items: a failed first page would otherwise fire this as the error view
  // settles and load page 2 in its place, skipping the first 20 posts.
  // pageError: the footer swap would otherwise re-fire it in a loop offline.
  const onEndReached = useCallback(() => {
    if (!landed.current.more || pageError || items.length === 0 || loadingRef.current) return;
    loadPage(landed.current.page + 1);
  }, [pageError, items.length, loadPage]);

  const nothing = !loading && items.length === 0;
  useEffect(() => { onNothing?.(nothing); }, [nothing, onNothing]);

  const searchingMore = !!filter && hasMore && !pageError && !error && items.length > 0 && shownItems.length < MIN_FILTERED_ROWS;
  useEffect(() => {
    if (searchingMore) loadPage(page + 1);
  }, [searchingMore, page, loadPage]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setLoading(true);
    setItems([]);
    loadPage(0, true);
  }, [loadPage]);

  const keyExtractor = useCallback((item: PostItem, index: number) => {
    const created = (item as any).createdAt || (item as any).created_at || "nocreated";
    return `${item.id || (item as any).tokenId || "post"}-${created}-${index}`;
  }, []);

  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(keyExtractor);
  const drawn = useAskAhead(shownItems.length, onEndReached);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<PostItem>) => {
      drawn(index);
      return (
        <VisibleFeedCard
          item={item as any}
          cinematic={cinematic}
          // Without this FeedCard falls back to isVisible=true and every one
          // of the eleven windowed rows attaches its own native player.
          store={visibilityStore}
          rowKey={keyExtractor(item, index)}
          onCategorySelect={ignoreCategory}
        />
      );
    },
    [visibilityStore, keyExtractor, cinematic, drawn]
  );

  // Nothing under the skeleton, empty or first-page error views. The spinner
  // and the Retry row share one fixed height so swapping them never changes
  // the content length (which would re-fire onEndReached and jump the list).
  const ListFooter = useMemo(() => {
    if (items.length === 0) return null;
    if (pageError) {
      return (
        <Pressable
          onPress={() => loadPage(page + 1)}
          accessibilityRole="button"
          className="flex-row items-center justify-center px-4 active:opacity-70"
          style={{ height: FOOTER_HEIGHT, gap: 8 }}
        >
          <Text
            className="text-theme-neutrals-400 text-sm"
            style={{ flexShrink: 1 }}
            numberOfLines={2}
          >
            {t("common.failedToLoad")}
          </Text>
          <Text className="text-white text-sm font-medium">{t("common.retry")}</Text>
        </Pressable>
      );
    }
    if (!hasMore) return null;
    return (
      <View className="items-center justify-center" style={{ height: FOOTER_HEIGHT }}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }, [hasMore, pageError, items.length, page, loadPage, t]);

  const emptyMessage = useMemo(() => {
    switch (variant) {
      case "liked":
        return t("profile.emptyLiked");
      case "saved":
        return t("profile.emptySaved");
      case "unlocked":
        return t("profile.emptyUnlocked");
      case "watched":
        return t("profile.emptyWatched");
      case "folder":
        return t("profile.emptyFolder");
      case "myPosts":
      default:
        return t("profile.emptyPosts");
    }
  }, [variant, t]);

  const ListEmpty = useMemo(() => {
    if (loading || searchingMore) {
      return (
        <View>
          <FeedCardSkeleton count={4} />
        </View>
      );
    }
    // Failed load: offer a retry instead of claiming the list is empty.
    // Mirrors the pattern already used in components/Home/InfiniteVideoFeed.tsx.
    if (error) {
      return (
        <LoadErrorState art="posts" gutter={16}
          // Show the skeleton while it retries; a replace load never sets it.
          onRetry={() => {
            setLoading(true);
            loadPage(0, true);
          }}
        />
      );
    }
    return (
      <PageEmpty gutter={16}
        icon={
          <View style={{ marginBottom: 16 }}>
            <Icon
              name={variant === "saved" || variant === "folder" ? "Bookmark" : variant === "liked" ? "Heart" : variant === "unlocked" ? "LockOpen" : variant === "watched" ? "History" : "LayoutGrid"}
              size={40}
              color="#A1A1AA"
            />
          </View>
        }
        title={items.length > 0 && filteredEmptyMessage ? filteredEmptyMessage : emptyMessage}
      />
    );
  }, [loading, searchingMore, error, variant, emptyMessage, loadPage, t, items.length, filteredEmptyMessage]);

  return (
    <View className="flex-1">
      <MenuViewport>
      <FlatList
      className="flex-1 bg-theme-neutrals-900"
      data={shownItems}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      onEndReached={onEndReached}
      onEndReachedThreshold={PAGE_LEAD}
      ListFooterComponent={ListFooter}
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      // Was 11 — twenty-plus feed cards resident at once on a profile list.
      windowSize={7}
      removeClippedSubviews={false}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      refreshControl={
        <DeHubRefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#fff"
        />
      }
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: bottomPadding,
        flexGrow: shownItems.length === 0 && !loading ? 1 : undefined,
      }}
      ListEmptyComponent={ListEmpty}
      showsVerticalScrollIndicator={false}
      />
      </MenuViewport>
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
};

export default PostsInfiniteList;
