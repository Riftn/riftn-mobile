import { useTranslation as _useCopy } from 'react-i18next';
import LoadErrorState from "../ui/LoadErrorState";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import Animated from "react-native-reanimated";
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
  View,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import CompactVideoCard from "./CompactVideoCard";
import { useRowVisibility, type FeedVisibilityStore } from "../../libs/feedVisibility";
import CompactVideoCardSkeleton from "./CompactVideoCardSkeleton";
import FeedCard from "./FeedCard";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { getUserVideos, getUserLiveVideos, getLikedNFTs } from "../../services/user.service";
import { GetNFTsResult } from "../../services/nft.service";
import ProfileEmptyState from "../Profile/ProfileEmptyState";
import { isTabListFresh, readTabList, writeTabList } from "../../libs/tab-list-cache";
import { useRefreshOnReturn } from "../../hooks/useRefreshOnReturn";
import { PaneAnimatedFlatList } from "../Profile/profilePaneScroll";
import { RouteBusyMark } from "../../context/RouteBusyContext";
import { growingPage, MOST_TILES, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";

interface CompactVideoInfiniteListProps {
  address: string; // user address to fetch videos for
  listRef?: React.RefObject<FlatList<any> | null>;
  pageSize?: number;
  enablePreview?: boolean; // preview disabled automatically for live unless forced
  onLoadedFirstPage?: (count: number) => void;
  bottomPadding?: number; // extra bottom inset (e.g., tab bar height)
  variant?: "videos" | "live" | "liked";
  ListHeaderComponent?: React.ReactElement | null;
  showCreator?: boolean; // forward to CompactVideoCard
  cinematic?: boolean;
  grid?: boolean;
  /**
   * With `grid`: the profile Videos gallery, tall 9:16 tiles two across, each
   * with a ⋮ that opens the post's full menu.
   */
  tall?: boolean;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onBeforeNavigate?: () => void;
  /** Ordering, threaded from the profile toolbar. Presets cannot express "oldest". */
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  /** Free text, matched server-side against title and description. */
  search?: string;
  /** Filter panel state, threaded from the profile toolbar. */
  category?: string;
  range?: string;
  isPPV?: boolean;
  hasBounty?: boolean;
  isLocked?: boolean;
}

interface VideoItem extends GetNFTsResult {}

const DEFAULT_PAGE_SIZE = 40;
/** Videos still to be drawn when the next page is asked for: a hard flick passes about forty. */
const VIDEOS_AHEAD = 48;

function CompactLiveRow({ store, rowKey, ...props }: React.ComponentProps<typeof CompactVideoCard> & {
  store: FeedVisibilityStore;
  rowKey: string;
}) {
  const { isVisible } = useRowVisibility(store, rowKey);
  return <CompactVideoCard {...props} visibleLiveRow={isVisible} />;
}

const CompactVideoInfiniteList: React.FC<CompactVideoInfiniteListProps> = ({
  address,
  listRef,
  pageSize = DEFAULT_PAGE_SIZE,
  enablePreview,
  onLoadedFirstPage,
  bottomPadding = 0,
  variant = "videos",
  ListHeaderComponent = null,
  showCreator = true,
  cinematic = false,
  grid = false,
  tall = false,
  onScroll,
  sortBy,
  sortOrder,
  search,
  category,
  range,
  isPPV,
  hasBounty,
  isLocked,
  onBeforeNavigate,
}) => {
  const { t: _copy } = _useCopy();
  const cacheKey = JSON.stringify([variant, address, pageSize, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked]);
  // The Live list can change between visits, even within the tab cache TTL.
  const cacheable = variant !== "live";
  const cached = useMemo(() => cacheable ? readTabList<VideoItem>(cacheKey) : undefined, [cacheKey, cacheable]);
  const [items, setItems] = useState<VideoItem[]>(() => cached?.items ?? []);
  const [page, setPage] = useState(() => cached?.page ?? 0);
  const [hasMore, setHasMore] = useState(() => (cached ? !cached.end : true));
  const [loading, setLoading] = useState(() => !cached);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const loadingRef = useRef(false);

  const fetcher = useCallback(
    (addr: string, opts: { page: number; unit: number }) => {
      if (variant === "live") return getUserLiveVideos(addr, opts as any);
      if (variant === "liked") return getLikedNFTs(addr, opts as any);
      // Ordering, search and the filter panel only apply to a creator's own
      // videos; the live and liked lists have their own shape and ordering.
      return getUserVideos(addr, {
        ...(opts as any),
        sortBy,
        sortOrder,
        q: search || undefined,
        category: category || undefined,
        range: range || undefined,
        // Only ever true — `false` would exclude free posts rather than widen.
        isPPV: isPPV || undefined,
        hasBounty: hasBounty || undefined,
        isLocked: isLocked || undefined,
      });
    },
    [variant, sortBy, sortOrder, search, category, range, isPPV, hasBounty, isLocked]
  );

  const resolvedEnablePreview = enablePreview ?? variant !== "live";

  /** The Live list is never kept, so it remembers itself when it was read. */
  const loadedAtRef = useRef<number | undefined>(undefined);
  const loadPage = useCallback(
    async (targetPage: number, replace = false) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      if (targetPage === 0 && !replace) setLoading(true);
      setFailed(false);
      try {
        const asked = growingPage(targetPage, pageSize, MOST_TILES);
        const res = await fetcher(address, { page: asked.page, unit: asked.limit });
        const newItems = res?.result || [];
        setHasMore(newItems.length === asked.limit);
        setItems((prev) => (replace ? newItems : [...prev, ...newItems]));
        setPage(targetPage);
        loadedAtRef.current = Date.now();
        if (targetPage === 0 && onLoadedFirstPage)
          onLoadedFirstPage(newItems.length);
      } catch (e) {
        console.warn("[CompactVideoInfiniteList] loadPage error", e);
        if (targetPage === 0) setFailed(true);
      } finally {
        loadingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [address, pageSize, onLoadedFirstPage, fetcher]
  );

  useEffect(() => {
    // Back on a tab it showed a moment ago: keep that, no spinner, no refetch.
    const hit = cacheable ? readTabList<VideoItem>(cacheKey) : undefined;
    if (hit && isTabListFresh(hit)) {
      setItems(hit.items);
      setPage(hit.page);
      setHasMore(!hit.end);
      setLoading(false);
      return;
    }
    loadPage(0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadPage]);

  useEffect(() => {
    if (cacheable && !loading && items.length > 0) writeTabList(cacheKey, items, page, !hasMore);
  }, [cacheable, cacheKey, items, page, hasMore, loading]);

  // Deep in the videos the reader keeps their place.
  useRefreshOnReturn(
    () => (loading ? undefined : cacheable ? readTabList(cacheKey)?.savedAt : loadedAtRef.current),
    () => { if (page === 0) void loadPage(0, true); },
  );

  const onEndReached = useCallback(() => {
    if (!hasMore || loadingRef.current) return;
    loadPage(page + 1);
  }, [hasMore, page, loadPage]);

  const onRefresh = useCallback(() => {
    // For pull-to-refresh we want to show skeletons again, so clear items and set loading.
    setRefreshing(true);
    setLoading(true);
    setItems([]); // triggers ListEmptyComponent skeletons
    loadPage(0, true);
  }, [loadPage]);

  const keyExtractor = useCallback((item: VideoItem, index: number) => {
    const created =
      (item as any).createdAt ||
      (item as any).stream?.createdAt ||
      (item as any).created_at ||
      "nocreated";
    return `${item.id || (item as any).tokenId || "vid"}-${created}-${index}`;
  }, []);

  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(keyExtractor);

  const tallGrid = grid && tall;
  // Phones fit 3 tall tiles across (more videos at a glance); tablets keep 2.
  const { width: screenWidth } = useUprightWindow();
  const tallColumns = screenWidth >= 768 ? 2 : 3;
  // ⋮ on a tall tile opens that post's full menu. A card for it is mounted
  // out of sight and shows only the menu and its sheets (as on the All tab).
  const [held, setHeld] = useState<VideoItem | null>(null);
  const openMenu = useCallback((nft: VideoItem) => setHeld(nft), []);
  const heldMenu = useMemo(() => ({ onDone: () => setHeld(null) }), []);

  const drawn = useAskAhead(items.length, onEndReached, VIDEOS_AHEAD);
  const reading = useRef(false);
  const startReading = useCallback(() => { reading.current = true; }, []);

  // Subscribe inside individual rows so viewability changes leave renderItem stable.
  const feedCards = cinematic && !grid;
  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<VideoItem>) => {
      // Opening the tab asks for what fills it. The rest once a finger moves it.
      if (reading.current) drawn(index);
      if (feedCards) {
        const key = keyExtractor(item, index);
        return (
          <View className="px-2">
            <VisibleFeedCard
              item={item as unknown as UnifiedFeedItem}
              cinematic
              store={visibilityStore}
              rowKey={key}
              onBeforeNavigate={onBeforeNavigate}
            />
          </View>
        );
      }
      if (variant === "live" && !grid) {
        return (
          <CompactLiveRow
            store={visibilityStore}
            rowKey={keyExtractor(item, index)}
            nft={item}
            enablePreview={resolvedEnablePreview}
            showCreator={showCreator}
            onBeforeNavigate={onBeforeNavigate}
          />
        );
      }
      return (
        <CompactVideoCard
          nft={item as any}
          grid={grid}
          tall={tallGrid}
          tallColumns={tallColumns}
          onMenu={tallGrid ? openMenu : undefined}
          enablePreview={resolvedEnablePreview}
          showCreator={showCreator}
          onBeforeNavigate={onBeforeNavigate}
        />
      );
    },
    [variant, grid, tallGrid, tallColumns, openMenu, keyExtractor, feedCards, visibilityStore, resolvedEnablePreview, showCreator, onBeforeNavigate, drawn]
  );

  const ListFooter = useMemo(() => {
    if (!hasMore) return null;
    return (
      <View className="py-4 items-center">
        <ActivityIndicator color="#fff" />
      </View>
    );
  }, [hasMore]);

  // The top gap goes under a profile header, not above it, so the header sits
  // at the same height as on every other profile tab.
  const topGap = cinematic ? 0 : 8;
  const header = useMemo(
    () => (ListHeaderComponent ? <>{ListHeaderComponent}<View style={{ height: topGap }} /></> : undefined),
    [ListHeaderComponent, topGap],
  );
  // Stable style objects: a new columnWrapperStyle makes FlatList rebuild its
  // row renderer, which re-renders every cell on each render of this list.
  const columnWrapperStyle = useMemo(
    () => (tallGrid ? { paddingHorizontal: tallColumns === 3 ? 2 : 4 } : undefined),
    [tallGrid, tallColumns],
  );
  const hasHeader = !!ListHeaderComponent;
  const contentContainerStyle = useMemo(
    () => ({ paddingTop: hasHeader ? 0 : topGap, paddingBottom: bottomPadding }),
    [hasHeader, topGap, bottomPadding],
  );

  return (
    <View className="flex-1">
      <PaneAnimatedFlatList
        key={tallGrid ? `tall-${tallColumns}` : grid ? "grid" : "list"}
        numColumns={tallGrid ? tallColumns : grid ? 3 : 1}
        columnWrapperStyle={columnWrapperStyle}
        ref={listRef}
      className="flex-1 bg-theme-background"
      data={items}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      onEndReached={onEndReached}
      onEndReachedThreshold={PAGE_LEAD}
      onScroll={onScroll}
      onScrollBeginDrag={startReading}
      scrollEventThrottle={16}
      ListFooterComponent={ListFooter}
      initialNumToRender={10}
      windowSize={11}
      removeClippedSubviews={false}
      ListHeaderComponent={header}
      refreshControl={
        <DeHubRefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#fff"
        />
      }
      contentContainerStyle={contentContainerStyle}
      ListEmptyComponent={
        !loading && failed ? (
          <LoadErrorState art="videos" onRetry={() => { setLoading(true); void loadPage(0, true); }} />
        ) : !loading ? (
          <ProfileEmptyState
            kind={variant === "live" ? "live" : "videos"}
            title={variant === "live" ? _copy("copy.25d36bfae913", { defaultValue: "No live streams yet" }) : _copy("copy.7b1fd32345ce", { defaultValue: "No videos yet" })}
          />
        ) : tallGrid ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: tallColumns === 3 ? 2 : 4 }}>
            <RouteBusyMark />
            {Array.from({ length: tallColumns * 2 }).map((_, i) => (
              <View key={`tall-sk-${i}`} style={{ width: tallColumns === 3 ? "33.3333%" : "50%", padding: tallColumns === 3 ? 2 : 4 }}>
                <View style={{ width: "100%", aspectRatio: 9 / 16, borderRadius: tallColumns === 3 ? 10 : 14, backgroundColor: "hsla(240,5%,50%,0.14)" }} />
              </View>
            ))}
          </View>
        ) : cinematic ? (
          <View className="px-2"><FeedCardSkeleton count={6} cinematic edgeInset={8} /></View>
        ) : (
          <View>
            <RouteBusyMark />
            {Array.from({ length: 6 }).map((_, i) => (
              <CompactVideoCardSkeleton key={`sk-${i}`} />
            ))}
          </View>
        )
      }
      showsVerticalScrollIndicator={false}
      />
      <DeHubRefreshMark refreshing={refreshing} />
      {held ? (
        <View key={String(held.tokenId ?? (held as any).id)} pointerEvents="none" style={{ position: "absolute", left: -10000, top: 0, width: 360, opacity: 0 }}>
          <FeedCard item={held as unknown as UnifiedFeedItem} isVisible={false} isAutoplayActive={false} menuHost={heldMenu} />
        </View>
      ) : null}
    </View>
  );
};

export default CompactVideoInfiniteList;
