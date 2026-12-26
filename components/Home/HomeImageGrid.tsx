import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { useTranslation } from "react-i18next";
import {
  View,
  FlatList,
  Platform,
  TouchableOpacity,
  useWindowDimensions,
  StyleSheet,
  Text,
  NativeSyntheticEvent,
  NativeScrollEvent,
  ViewToken,
} from "react-native";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import SmartImage from "../common/SmartImage";
import MatureTileCover, { useMatureCovered } from "./MatureTileCover";
import { rememberPhoto } from "../../libs/photos-on-hand";
import { isTransformReachable } from "../../libs/cdnImage";
import { useNavigation, useScrollToTop } from "@react-navigation/native";
import Icon from "../ui/Icon";
import { getUnifiedFeed } from "../../services/feed.unified.service";
import type { UnifiedFeedItem, UnifiedFeedParams } from "../../services/feed.unified.service";
import { buildFeedImageUrls, getImageUrl } from "../../libs/misc";
import { gridPosterWidth } from "./ShortsGridCard";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { theme } from "../../theme";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { flattenFeedPages, nextFeedPage } from "../../libs/feed-pages";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_TAB_LINE } from "../../theme/minimal";
import { createFeedVisibilityStore, useRowVisibility, type FeedVisibilityStore } from "../../libs/feedVisibility";
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { captureScrollStopTouch } from "../../libs/scrollActivity";
import { RouteBusyMark } from "../../context/RouteBusyContext";
import { growingPage, MOST_TILES, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";
import { useWarmAhead } from "../../hooks/useWarmAhead";

// Minimal: tiles sit on black while their image loads, and an empty tile or a
// skeleton cell is a faint lift off black rather than a grey square.
const MINIMAL_TILE_BG = "#000";
const MINIMAL_PLACEHOLDER_BG = "rgba(255,255,255,0.04)";

export interface HomeImageGridHandle {
  scrollToTopAndRefresh: () => void;
  /** Back to the top without a refresh (the lit tab tapped while scrolled down). */
  scrollToTop: () => void;
}

interface HomeImageGridProps {
  active?: boolean;
  params?: Partial<UnifiedFeedParams>;
  pageSize?: number;
  gridRef?: React.MutableRefObject<HomeImageGridHandle | null>;
  headerInset?: number;
  /** Reanimated worklet scroll handler — when provided, scroll events stay on the UI thread. */
  scrollHandler?: any;
  onScrollOffset?: (offsetY: number, deltaY: number) => void;
  onScrollEnd?: () => void;
  onScrollBegin?: () => void;
  onRefresh?: () => void;
  /**
   * Opens the tapped post in the host's image drawer. Hosts that don't have one
   * (nothing today, but the grid doesn't need to know that) fall back to
   * pushing the ImageFeed screen.
   */
  onOpenImageFeed?: (index: number, items: UnifiedFeedItem[]) => void;
}

// Animated wrapper so a worklet onScroll runs on the UI thread; cast keeps FlatList generics.
const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

const GRID_GAP = 2;
const GRID_PADDING = 16;
/** How long the tiles on screen get before the next ones are prefetched. */
const TILE_PREFETCH_DELAY_MS = 1500;
/** Rows still to be drawn when the next page is asked for: a hard flick passes about twenty. */
const ROWS_AHEAD = 24;

// Tile sizes come from the live window width (useWindowDimensions), so
// split-screen and unfolding re-flow the grid instead of keeping the width
// the app started with.
const gridMetrics = (screenWidth: number) => {
  const small = (screenWidth - GRID_PADDING - GRID_GAP * 2) / 3;
  const big = small * 2 + GRID_GAP;
  const rowHeights = [big + GRID_GAP, big + GRID_GAP, small + GRID_GAP];
  return { small, big, rowHeights, patternHeight: rowHeights[0] + rowHeights[1] + rowHeights[2] };
};
type GridMetrics = ReturnType<typeof gridMetrics>;

interface GridItemProps {
  item: UnifiedFeedItem;
  index: number;
  size: number;
  onPress: (index: number) => void;
  store: FeedVisibilityStore;
  rowKey: string;
}

/**
 * The picture a tile shows, fetched at no more than 2x pixels (see
 * gridPosterWidth). Also used to fetch tiles ahead of the scroll.
 */
function gridTileUri(item: UnifiedFeedItem, size: number): string | null {
  const widthPt = gridPosterWidth(size);
  const urls: string[] = Array.isArray(item.imageUrls) ? item.imageUrls : [];
  // API-served post images are on a different host to the CDN and are not a
  // transformable remote source, so these stay as-is; only the CDN fallback
  // below can be sized. Tapping a tile opens the full-size original in the
  // drawer either way.
  if (urls.length > 0) return buildFeedImageUrls([urls[0]], widthPt)[0] || null;
  return getImageUrl(item.imageUrl || item.thumbnailUrl || "", widthPt) || null;
}

/** Tile size at a list index: the pattern is big+2, 2+big, then 3 small. */
function gridTileSize(m: GridMetrics, index: number): number {
  const rowType = Math.floor(index / 3) % 3;
  const pos = index % 3;
  return (rowType === 0 && pos === 0) || (rowType === 1 && pos === 2) ? m.big : m.small;
}

const GridItem = memo<GridItemProps>(({ item, index, size, onPress, store, rowKey }) => {
  const imageUri = useMemo(
    () => gridTileUri(item, size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item.imageUrls, item.imageUrl, item.thumbnailUrl, size],
  );

  const hasMultiple = (item.imageUrls?.length ?? 0) > 1;
  const covered = useMatureCovered(item.contentRating);
  const handlePress = useCallback(() => onPress(index), [onPress, index]);
  const { isMinimal } = useAppTheme();
  const [animatedUri, setAnimatedUri] = useState<string | null>(null);
  const android = Platform.OS === "android";
  // Static thumbnails have no playback to pause at drag start or resume at rest.
  const canAnimate = !android || (!!imageUri && animatedUri === imageUri);
  const { isVisible } = useRowVisibility(canAnimate ? store : null, rowKey);
  const settled = useSettledAutoplay(isVisible, imageUri ?? undefined, 400, android);

  if (!imageUri) return <View style={[styles.tile, { width: size, height: size, backgroundColor: isMinimal ? MINIMAL_PLACEHOLDER_BG : "#262626" }]} />;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={handlePress}
      style={[styles.tile, { width: size, height: size, backgroundColor: isMinimal ? MINIMAL_TILE_BG : "#262626" }]}
    >
      {/* SmartImage, not a bare Image: when dehub.io's resizer stalls or
          can't be reached, a tile falls back to the original file instead of
          staying blank. A bare Image left tiles empty for over a minute (the
          resized requests timed out) while the same photo opened at once on
          tap. It also starts and stops GIFs with `autoplay`. */}
      {covered ? <MatureTileCover /> : <SmartImage
        autoplay={settled}
        source={imageUri}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        recyclingKey={`home-grid-${item.tokenId || item.id}`}
        // Glide bounds its memory cache; keep recently decoded thumbnails so
        // reversing a scroll does not decode them again from disk.
        cachePolicy="memory-disk"
        transition={android ? 0 : 150}
        onLoad={event => {
          rememberPhoto(imageUri);
          if (android) setAnimatedUri(event.source.isAnimated === false ? null : imageUri);
        }}
      />}
      {hasMultiple && (
        <View style={styles.multipleImagesIcon}>
          <Icon name="Copy" size={16} color="#FFFFFF" />
        </View>
      )}
    </TouchableOpacity>
  );
}, (prev, next) =>
  prev.item === next.item &&
  prev.item.tokenId === next.item.tokenId &&
  prev.size === next.size &&
  prev.index === next.index &&
  prev.store === next.store &&
  prev.rowKey === next.rowKey &&
  prev.onPress === next.onPress
);

interface GridRowData {
  key: string;
  rowType: 0 | 1 | 2;
  startIndex: number;
}

const buildGridRows = (count: number): GridRowData[] => {
  const rows: GridRowData[] = [];
  let index = 0;
  let rowNum = 0;
  while (index < count) {
    const rowType = (rowNum % 3) as 0 | 1 | 2;
    rows.push({ key: `hgr-${rowNum}`, rowType, startIndex: index });
    index += 3;
    rowNum++;
  }
  return rows;
};

interface GridRowProps {
  row: GridRowData;
  data: UnifiedFeedItem[];
  onItemPress: (index: number) => void;
  m: GridMetrics;
  store: FeedVisibilityStore;
}

const GridRow = memo<GridRowProps>(({ row, data, onItemPress, m, store }) => {
  const { rowType, startIndex } = row;
  const { small: SMALL_SIZE, big: BIG_SIZE } = m;
  const a = data[startIndex];
  const b = data[startIndex + 1];
  const c = data[startIndex + 2];

  if (rowType === 0) {
    return (
      <View style={styles.patternRow}>
        {a && <GridItem item={a} index={startIndex} size={BIG_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
        <View style={styles.stackedColumn}>
          {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
          {c && <GridItem item={c} index={startIndex + 2} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
        </View>
      </View>
    );
  }
  if (rowType === 1) {
    return (
      <View style={styles.patternRow}>
        <View style={styles.stackedColumn}>
          {a && <GridItem item={a} index={startIndex} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
          {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
        </View>
        {c && <GridItem item={c} index={startIndex + 2} size={BIG_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
      </View>
    );
  }
  return (
    <View style={styles.equalRow}>
      {a && <GridItem item={a} index={startIndex} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
      {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
      {c && <GridItem item={c} index={startIndex + 2} size={SMALL_SIZE} onPress={onItemPress} store={store} rowKey={row.key} />}
    </View>
  );
}, (prev, next) =>
  // A new page hands every row a new `data` array. Only this row's three tiles
  // matter, so rows already on screen skip the re-render a page arrival caused.
  prev.row.key === next.row.key &&
  prev.row.startIndex === next.row.startIndex &&
  prev.onItemPress === next.onItemPress &&
  prev.m === next.m &&
  prev.store === next.store &&
  prev.data[prev.row.startIndex] === next.data[next.row.startIndex] &&
  prev.data[prev.row.startIndex + 1] === next.data[next.row.startIndex + 1] &&
  prev.data[prev.row.startIndex + 2] === next.data[next.row.startIndex + 2]
);

const GridSkeleton: React.FC = () => {
  const { isMinimal } = useAppTheme();
  const { small: SMALL_SIZE, big: BIG_SIZE } = gridMetrics(useWindowDimensions().width);
  const cell = isMinimal ? [styles.skeletonItem, styles.minimalSkeletonItem] : styles.skeletonItem;
  return (
    <View style={{ opacity: 0.6 }}>
      <RouteBusyMark />
      {[0, 1].map((p) => (
        <React.Fragment key={p}>
          <View style={styles.patternRow}>
            <SkeletonBlock style={[cell, { width: BIG_SIZE, height: BIG_SIZE, borderRadius: 0 }]} />
            <View style={styles.stackedColumn}>
              <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
              <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
            </View>
          </View>
          <View style={styles.patternRow}>
            <View style={styles.stackedColumn}>
              <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
              <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
            </View>
            <SkeletonBlock style={[cell, { width: BIG_SIZE, height: BIG_SIZE, borderRadius: 0 }]} />
          </View>
          <View style={styles.equalRow}>
            <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
            <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
            <SkeletonBlock style={[cell, { width: SMALL_SIZE, height: SMALL_SIZE, borderRadius: 0 }]} />
          </View>
        </React.Fragment>
      ))}
    </View>
  );
};

const getGridItemLayout = (m: GridMetrics, index: number) => {
  const patternGroup = Math.floor(index / 3);
  const rowInPattern = index % 3;
  const offset =
    patternGroup * m.patternHeight +
    (rowInPattern >= 1 ? m.rowHeights[0] : 0) +
    (rowInPattern >= 2 ? m.rowHeights[1] : 0);
  return { length: m.rowHeights[rowInPattern], offset, index };
};

const HomeImageGrid: React.FC<HomeImageGridProps> = ({
  active = true,
  params,
  pageSize = 20,
  gridRef,
  headerInset = 0,
  scrollHandler,
  onScrollOffset,
  onScrollEnd,
  onScrollBegin,
  onRefresh: onRefreshProp,
  onOpenImageFeed,
}) => {
  const { t } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const { isMinimal } = useAppTheme();
  const { width: screenWidth } = useWindowDimensions();
  const metrics = useMemo(() => gridMetrics(screenWidth), [screenWidth]);
  const listRef = useRef<FlatList>(null);
  const prevYRef = useRef(0);
  const visibilityStore = useMemo(() => createFeedVisibilityStore(active), []);
  const scrollingRef = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => visibilityStore.setLive(active && !scrollingRef.current), [active, visibilityStore]);
  const reading = useRef(false);
  const beginScroll = useCallback(() => {
    reading.current = true;
    scrollingRef.current = true;
    visibilityStore.setLive(false);
    onScrollBegin?.();
  }, [onScrollBegin, visibilityStore]);
  const endScroll = useCallback(() => {
    scrollingRef.current = false;
    visibilityStore.setLive(activeRef.current);
    onScrollEnd?.();
  }, [onScrollEnd, visibilityStore]);
  const scrollLifecycle = useFeedScrollLifecycle(beginScroll, endScroll, active);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    visibilityStore.update(new Set(viewableItems.filter(v => v.isViewable).map(v => (v.item as GridRowData).key)), null);
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 20, minimumViewTime: 150 }).current;

  // Fixed height — see the note in InfiniteVideoFeed. Animating this resized the
  // list's content box on every frame of the header animation, which relaid out
  // the grid mid-scroll and shifted every row below it.
  const topSpacerStyle = useMemo(() => ({ height: headerInset }), [headerInset]);
  // Memoised so the header cell isn't a fresh element (and a fresh measurement)
  // on every list render.
  const listHeader = useMemo(() => <View style={topSpacerStyle} />, [topSpacerStyle]);

  const navigation = useNavigation<any>();

  useScrollToTop(listRef);

  const mergedParams = useMemo(() => ({
    ...(params || {}),
    postType: "feed-images" as const,
  }), [params]);

  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["home-images", mergedParams, pageSize],
    [mergedParams, pageSize],
  );

  // Cached + revalidated by react-query: switching tabs re-renders instantly
  // from cache (no skeleton flash) and refetches in the background when stale.
  const {
    data,
    error: queryError,
    isLoading: initialLoading,
    isFetchingNextPage: loadingMore,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => {
      const asked = growingPage(pageParam - 1, pageSize, MOST_TILES);
      return getUnifiedFeed({ ...mergedParams, limit: asked.limit, page: asked.page + 1 });
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, _allPages, lastPageParam) =>
      nextFeedPage(lastPage, lastPageParam, growingPage(lastPageParam - 1, pageSize, MOST_TILES).limit),
  });

  // Offset paging repeats rows across the page boundary; keep the first copy.
  const publicPost = useHomePostFilter();
  const items = useMemo(() => {
    const rows = flattenFeedPages<UnifiedFeedItem>(data?.pages ?? [], () => false);
    return mergedParams.followingOnly ? rows : rows.filter(publicPost);
  }, [data, mergedParams.followingOnly, publicPost]);
  const endReached = hasNextPage === false;
  const error = queryError ? (queryError as Error).message || t("copy.3d2301d732a7", { defaultValue: "Failed to load" }) : null;

  const loadMore = useCallback(() => {
    if (initialLoading || loadingMore || refreshing || !hasNextPage) return;
    fetchNextPage().catch(() => {});
  }, [initialLoading, loadingMore, refreshing, hasNextPage, fetchNextPage]);

  // The first page is under two screens of tiles, so the first flick ran out of
  // it. The next one comes as soon as the tab is really open: once for each
  // first page, so a failed one is left to the scroll.
  const firstPage = data?.pages[0];
  const followed = useRef<typeof firstPage>(undefined);
  const pageCount = data?.pages.length ?? 0;
  useEffect(() => {
    if (!active || pageCount !== 1 || followed.current === firstPage) return;
    followed.current = firstPage;
    loadMore();
  }, [active, pageCount, firstPage, loadMore]);

  const onRefresh = useCallback(async () => {
    onRefreshProp?.();
    setRefreshing(true);
    try {
      // Drop everything past the first page before refetching. React Query
      // refetches every loaded page of an infinite query, so without this a
      // pull-to-refresh deep into the feed fires one request per loaded page.
      queryClient.setQueryData(queryKey, (old: any) =>
        old?.pages?.length > 1
          ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
          : old,
      );
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch, onRefreshProp, queryClient, queryKey]);

  useEffect(() => {
    if (!gridRef) return;
    gridRef.current = {
      scrollToTopAndRefresh: () => {
        onRefresh();
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      },
      scrollToTop: () => {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      },
    };
  }, [gridRef, onRefresh]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      const prevY = prevYRef.current;
      const delta = y - prevY;
      prevYRef.current = y;
      onScrollOffset?.(y, delta);
    },
    [onScrollOffset],
  );

  const viewerData = useRef({ items, mergedParams, onOpenImageFeed });
  viewerData.current = { items, mergedParams, onOpenImageFeed };
  const handleGridItemPress = useCallback((index: number) => {
    const current = viewerData.current;
    if (current.onOpenImageFeed) {
      current.onOpenImageFeed(index, current.items);
      return;
    }
    navigation.navigate(ScreenNames.ImageFeed as any, {
      initialIndex: index,
      initialItems: current.items,
      feedParams: current.mergedParams,
    });
  }, [navigation]);

  const gridRows = useMemo(() => buildGridRows(items.length), [items.length]);

  // Not while dehub.io's resizer is unreachable, when tiles fall back to the
  // full-size originals: a batch of those would hold up the visible ones.
  const tileUri = useCallback(
    (index: number) => (isTransformReachable() ? gridTileUri(items[index], gridTileSize(metrics, index)) : null),
    [items, metrics],
  );
  const tileReached = useWarmAhead(items.length, tileUri, { delay: TILE_PREFETCH_DELAY_MS });

  const rowDrawn = useAskAhead(gridRows.length, loadMore, ROWS_AHEAD);
  const renderGridRow = useCallback(
    ({ item: row, index }: { item: GridRowData; index: number }) => {
      // Opening the tab asks for what a first flick needs. The rest once a finger moves it.
      if (reading.current) rowDrawn(index);
      tileReached(row.startIndex);
      return <GridRow row={row} data={items} onItemPress={handleGridItemPress} m={metrics} store={visibilityStore} />;
    },
    [items, handleGridItemPress, metrics, visibilityStore, rowDrawn, tileReached],
  );
  const itemLayout = useCallback(
    (_data: any, index: number) => {
      const layout = getGridItemLayout(metrics, index);
      return { ...layout, offset: layout.offset + headerInset + 4 };
    },
    [metrics, headerInset],
  );

  const keyExtractor = useCallback((item: GridRowData) => item.key, []);

  if (initialLoading) {
    return (
      <View className="flex-1 px-2">
        {/* Same spacer the list carries in its ListHeaderComponent — without it
            the placeholder renders behind the collapsible header. */}
        <View style={topSpacerStyle} />
        <View className="rounded-xl overflow-hidden">
          <GridSkeleton />
        </View>
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View className="flex-1 items-center justify-center px-4">
        <Text className="text-theme-neutrals-200 mb-4">{error}</Text>
        <TouchableOpacity
          onPress={() => refetch()}
          className={isMinimal ? "px-5 py-2 border" : "px-5 py-2 rounded-xl bg-theme-neutrals-700"}
          // Minimal: outline only, no fill.
          style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
        >
          <Text className="text-theme-neutrals-50 font-medium">{t("common.retry")}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View className="flex-1 px-2" onStartShouldSetResponderCapture={captureScrollStopTouch}>
      <AnimatedFlatList
        ref={listRef}
        data={gridRows}
        keyExtractor={keyExtractor}
        renderItem={renderGridRow}
        getItemLayout={itemLayout}
        ListHeaderComponent={listHeader}
        // Reserve room for the floating nav pill; without it the last grid row
        // is stuck underneath it.
        contentContainerStyle={{ paddingTop: 4, paddingBottom: TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        maxToRenderPerBatch={1}
        windowSize={9}
        removeClippedSubviews={false}
        onEndReached={loadMore}
        onEndReachedThreshold={PAGE_LEAD}
        onScroll={scrollHandler ?? handleScroll}
        onScrollBeginDrag={scrollLifecycle.begin}
        onScrollEndDrag={scrollLifecycle.endDrag}
        onMomentumScrollBegin={scrollLifecycle.momentumBegin}
        onMomentumScrollEnd={scrollLifecycle.momentumEnd}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        // See InfiniteVideoFeed: 16 is below Android's 17ms throttle floor.
        scrollEventThrottle={scrollHandler ? 16 : 24}
        refreshControl={
          <DeHubRefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.accent}
            progressViewOffset={headerInset}
          />
        }
        ListFooterComponent={
          loadingMore ? (
            <View className="items-center py-6">
              <DeHubLoader size={32} />
            </View>
          ) : endReached && items.length > 0 ? (
            <View className="py-6 items-center">
              <Text className="text-theme-neutrals-400 text-xs">{t("feed.noMoreImages")}</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          !initialLoading && !loadingMore ? (
            <View className="flex-1 items-center justify-center py-20">
              <Icon name="Image" size={48} color="#555" />
              <Text className="text-theme-neutrals-400 text-sm mt-4">{t("feed.noImagesFound")}</Text>
            </View>
          ) : null
        }
      />
      <DeHubRefreshMark pill={active} refreshing={refreshing} topInset={headerInset} />
    </View>
  );
};

const styles = StyleSheet.create({
  tile: {
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  multipleImagesIcon: {
    position: "absolute",
    top: 8,
    right: 8,
  },
  patternRow: {
    flexDirection: "row",
    marginBottom: GRID_GAP,
    gap: GRID_GAP,
  },
  stackedColumn: {
    gap: GRID_GAP,
  },
  equalRow: {
    flexDirection: "row",
    marginBottom: GRID_GAP,
    gap: GRID_GAP,
  },
  skeletonItem: {
    borderRadius: 12,
  },
  minimalSkeletonItem: {
    backgroundColor: MINIMAL_PLACEHOLDER_BG,
  },
});

export default memo(HomeImageGrid);
