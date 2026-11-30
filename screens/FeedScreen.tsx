import SkeletonBlock from '../components/Feed/SkeletonBlock';
import React, { useCallback, useEffect, useMemo, useState, useRef, memo } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  useWindowDimensions,
  ActivityIndicator,
  ListRenderItemInfo,
} from "react-native";
import { useBackPress } from "../hooks/useBackPress";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { Image } from "expo-image";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useIsFocused } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { theme } from "../theme";
import CategorySelector from "../components/Home/CategorySelector";
import CategorySelectorSkeleton from "../components/Home/CategorySelectorSkeleton";
import FeedFilterPanel, {
  FeedFilters,
} from "../components/Home/FeedFilterPanel";
import FeedCard, { resolveContentType } from "../components/Home/FeedCard";
import { canOpenPostVideoViewer, postVideoViewerParams } from '../navigation/postVideoViewerParams';
import { useWarmVideoViewer } from '../navigation/useWarmVideoViewer';
import FeedFilterLoader from "../components/Home/FeedFilterLoader";
import { useFeedFilterTransition } from "../hooks/useFeedFilterTransition";
import { useFeedCardVisibility } from "../hooks/useFeedCardVisibility";
import { useAuthState } from "../context/AuthContext";
import { getCategoriesCached } from "../services/nft.service";
import { getUnifiedFeed } from "../services/feed.unified.service";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import type { FeedRange, FeedSortBy } from "../services/feed.unified.service";
import { buildFeedImageUrls, getImageUrl } from "../libs";
import { useCollapsibleHeader } from "../hooks/useCollapsibleHeader";
import { ScreenNames } from "../navigation/ScreenNames";
import { tabPressIntentOf } from "../navigation/tabPressIntent";
import { RouteBusyMark } from "../context/RouteBusyContext";

const fallbackCategories = ["All"];

const GRID_GAP = 2;

// Grid layout constants — pattern repeats every 3 rows / 9 items:
// Row 0: 1 big (2×2) + 2 small stacked = 3 items  (height = BIG_SIZE)
// Row 1: 2 small stacked + 1 big (2×2) = 3 items  (height = BIG_SIZE)
// Row 2: 3 equal = 3 items                         (height = SMALL_SIZE)
// Sizes come from the live window width (useWindowDimensions), so split-screen
// and unfolding re-flow the grid instead of keeping the start-up width.
const gridMetrics = (screenWidth: number) => {
  const SMALL_SIZE = (screenWidth - GRID_GAP * 2) / 3;
  const BIG_SIZE = SMALL_SIZE * 2 + GRID_GAP;
  // Heights for each row in the 3-row pattern (including gap below)
  const ROW_HEIGHTS = [
    BIG_SIZE + GRID_GAP,   // row 0 — big + 2 small
    BIG_SIZE + GRID_GAP,   // row 1 — 2 small + big
    SMALL_SIZE + GRID_GAP, // row 2 — 3 equal
  ];
  const PATTERN_HEIGHT = ROW_HEIGHTS[0] + ROW_HEIGHTS[1] + ROW_HEIGHTS[2];
  return { SMALL_SIZE, BIG_SIZE, ROW_HEIGHTS, PATTERN_HEIGHT };
};
type GridMetrics = ReturnType<typeof gridMetrics>;

// ─── GridItem ───────────────────────────────────────────────
interface GridItemProps {
  item: UnifiedFeedItem;
  index: number;
  size: number;
  onPress: (index: number) => void;
}

/** The tile URL, sized to the tile — same builder HomeImageGrid uses. */
const gridImageUri = (item: UnifiedFeedItem, size: number): string | null => {
  const urls: string[] = Array.isArray(item.imageUrls) ? item.imageUrls : [];
  // The raw API origin served the full-resolution original for a third-of-a-
  // screen tile; the CDN path is resized to the tile. Tapping still opens the
  // original in the viewer.
  if (urls.length > 0) return buildFeedImageUrls([urls[0]], size)[0] || null;
  return getImageUrl(item.imageUrl || item.thumbnailUrl || "", size) || null;
};

/** Tile size at a feedData index, following buildGridRows' 3-row pattern. */
const gridTileSize = (index: number, m: GridMetrics): number => {
  const rowType = Math.floor(index / 3) % 3;
  const pos = index % 3;
  return (rowType === 0 && pos === 0) || (rowType === 1 && pos === 2)
    ? m.BIG_SIZE
    : m.SMALL_SIZE;
};

const GridItem = memo<GridItemProps>(({ item, index, size, onPress }) => {
  const imageUri = useMemo(
    () => gridImageUri(item, size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item.imageUrls, item.imageUrl, item.thumbnailUrl, size],
  );

  const hasMultiple = (item.imageUrls?.length ?? 0) > 1;
  const handlePress = useCallback(() => onPress(index), [onPress, index]);

  if (!imageUri) return <View style={{ width: size, height: size, backgroundColor: "#262626" }} />;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={handlePress}
      style={{ width: size, height: size, backgroundColor: "#262626" }}
    >
      <Image
        source={imageUri}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        recyclingKey={`grid-${item.tokenId || item.id}`}
        cachePolicy="memory-disk"
        transition={150}
      />
      {hasMultiple && (
        <View style={styles.multipleImagesIcon}>
          <Ionicons name="copy" size={16} color="#FFFFFF" style={styles.iconShadow} />
        </View>
      )}
    </TouchableOpacity>
  );
}, (prev, next) =>
  prev.item.tokenId === next.item.tokenId &&
  prev.size === next.size &&
  prev.index === next.index
);

// ─── Grid row types (virtualized via FlatList) ──────────────
// Each row in the grid FlatList renders 3 items from feedData.
interface GridRowData {
  key: string;
  rowType: 0 | 1 | 2; // 0 = big-left, 1 = big-right, 2 = three-equal
  startIndex: number;  // index into feedData
}

const buildGridRows = (count: number): GridRowData[] => {
  const rows: GridRowData[] = [];
  let index = 0;
  let rowNum = 0;
  while (index < count) {
    const rowType = (rowNum % 3) as 0 | 1 | 2;
    rows.push({ key: `gr-${rowNum}`, rowType, startIndex: index });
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
}

const GridRow = memo<GridRowProps>(({ row, data, onItemPress, m }) => {
  const { rowType, startIndex } = row;
  const { SMALL_SIZE, BIG_SIZE } = m;
  const a = data[startIndex];
  const b = data[startIndex + 1];
  const c = data[startIndex + 2];

  if (rowType === 0) {
    // Big left + 2 small stacked right
    return (
      <View style={styles.patternRow}>
        {a && <GridItem item={a} index={startIndex} size={BIG_SIZE} onPress={onItemPress} />}
        <View style={styles.stackedColumn}>
          {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} />}
          {c && <GridItem item={c} index={startIndex + 2} size={SMALL_SIZE} onPress={onItemPress} />}
        </View>
      </View>
    );
  }
  if (rowType === 1) {
    // 2 small stacked left + big right
    return (
      <View style={styles.patternRow}>
        <View style={styles.stackedColumn}>
          {a && <GridItem item={a} index={startIndex} size={SMALL_SIZE} onPress={onItemPress} />}
          {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} />}
        </View>
        {c && <GridItem item={c} index={startIndex + 2} size={BIG_SIZE} onPress={onItemPress} />}
      </View>
    );
  }
  // rowType === 2: 3 equal
  return (
    <View style={styles.equalRow}>
      {a && <GridItem item={a} index={startIndex} size={SMALL_SIZE} onPress={onItemPress} />}
      {b && <GridItem item={b} index={startIndex + 1} size={SMALL_SIZE} onPress={onItemPress} />}
      {c && <GridItem item={c} index={startIndex + 2} size={SMALL_SIZE} onPress={onItemPress} />}
    </View>
  );
});

// ─── Skeleton ───────────────────────────────────────────────
const GridSkeleton: React.FC = () => {
  const { SMALL_SIZE, BIG_SIZE } = gridMetrics(useWindowDimensions().width);
  return (
    <View style={{ opacity: 0.6 }}>
      <RouteBusyMark />
      {[0, 1].map((p) => (
        <React.Fragment key={p}>
          <View style={styles.patternRow}>
            <SkeletonBlock style={[styles.skeletonItem, { width: BIG_SIZE, height: BIG_SIZE }]} />
            <View style={styles.stackedColumn}>
              <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
              <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
            </View>
          </View>
          <View style={styles.patternRow}>
            <View style={styles.stackedColumn}>
              <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
              <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
            </View>
            <SkeletonBlock style={[styles.skeletonItem, { width: BIG_SIZE, height: BIG_SIZE }]} />
          </View>
          <View style={styles.equalRow}>
            <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
            <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
            <SkeletonBlock style={[styles.skeletonItem, { width: SMALL_SIZE, height: SMALL_SIZE }]} />
          </View>
        </React.Fragment>
      ))}
    </View>
  );
};

// ─── Default filter state ───────────────────────────────────
const defaultFilters: FeedFilters = {
  sortBy: "createdAt",
  dateRange: "",
  postType: "feed-images",
  contentAccess: [],
};

// ─── Deterministic row-height for getItemLayout ─────────────
const getGridItemLayout = ({ PATTERN_HEIGHT, ROW_HEIGHTS }: GridMetrics, index: number) => {
  // Each row in the pattern has a known height
  const patternGroup = Math.floor(index / 3);
  const rowInPattern = index % 3;
  const offset =
    patternGroup * PATTERN_HEIGHT +
    (rowInPattern >= 1 ? ROW_HEIGHTS[0] : 0) +
    (rowInPattern >= 2 ? ROW_HEIGHTS[1] : 0);
  return { length: ROW_HEIGHTS[rowInPattern], offset, index };
};

// Convert a feed-item index to the grid-row index that contains it
const itemIndexToRowIndex = (idx: number) => Math.floor(idx / 3);

const FeedScreen = () => {
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const { width: screenWidth } = useWindowDimensions();
  const gridM = useMemo(() => gridMetrics(screenWidth), [screenWidth]);

  const {
    headerAnimatedStyle,
    onHeaderLayout,
    scrollHandler,
    handleScroll: headerHandleScroll,
    handleScrollEnd,
    showHeader,
  } = useCollapsibleHeader();

  // ── View mode ──────────────────────────────────────────────
  const [isGridView, setIsGridView] = useState(true);

  // ── Feed data ──────────────────────────────────────────────
  const [feedData, setFeedData] = useState<UnifiedFeedItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [feedPage, setFeedPage] = useState(0);
  const [feedHasMore, setFeedHasMore] = useState(true);
  const feedLoadingRef = useRef(false);

  // ── Refs ───────────────────────────────────────────────────
  const feedListRef = useRef<FlatList<any>>(null);
  const gridListRef = useRef<FlatList<any>>(null);
  const currentVisibleIndex = useRef(0);
  const pendingScrollIndex = useRef<number | null>(null);

  // ── Grid → feed transition overlay ─────────────────────────
  const [transitionPending, setTransitionPending] = useState(false);
  const transitionPendingRef = useRef(false);
  const scrollTargetIndex = useRef<number | null>(null);

  const switchToGrid = useCallback(() => {
    setIsGridView(true);
    setTransitionPending(false);
    transitionPendingRef.current = false;
    setFilterPanelVisible(false);
    showHeader();
  }, [showHeader]);

  useBackPress(switchToGrid, !isGridView);

  // ── Filters & categories ───────────────────────────────────
  const [filterPanelVisible, setFilterPanelVisible] = useState(false);
  const [filters, setFilters] = useState<FeedFilters>(defaultFilters);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [categories, setCategories] = useState<string[]>(fallbackCategories);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setCategoriesLoading(true);
      const list = await getCategoriesCached();
      if (mounted && list?.length) {
        const cleaned = ["All", ...list.filter((c) => c && c.toLowerCase() !== "all")];
        setCategories(cleaned);
        if (!cleaned.includes(selectedCategory)) setSelectedCategory("All");
      }
      setCategoriesLoading(false);
    })();
    return () => { mounted = false; };
  }, []);

  const feedParams = useMemo(() => {
    const params: Record<string, any> = {
      category: selectedCategory !== "All" ? selectedCategory : undefined,
      sortBy: filters.sortBy as FeedSortBy,
      sortOrder: "desc" as const,
      postType: "feed-images",
      status: "all" as const,
    };
    if (filters.dateRange) params.range = filters.dateRange as FeedRange;
    return params;
  }, [selectedCategory, filters]);

  // ── Data fetching (single effect, no double-fetch) ─────────
  const fetchFeedData = useCallback(
    async (page: number, refresh = false) => {
      if (feedLoadingRef.current && !refresh) return;
      feedLoadingRef.current = true;

      if (refresh) setFeedRefreshing(true);
      else setFeedLoading(true);

      try {
        const response = await getUnifiedFeed({ ...feedParams, page, limit: 30 });
        const newItems = response.result || [];

        if (refresh || page === 0) {
          setFeedData(newItems);
        } else {
          // Deduplicate on append
          setFeedData((prev) => {
            const existingIds = new Set(prev.map((i) => i.tokenId ?? i.id));
            const unique = newItems.filter((i) => !existingIds.has(i.tokenId ?? i.id));
            return [...prev, ...unique];
          });
        }

        setFeedHasMore(response.pagination?.hasMore ?? newItems.length >= 30);
        setFeedPage(page);
      } catch (error) {
        console.error("[FeedScreen] Feed fetch error:", error);
      } finally {
        feedLoadingRef.current = false;
        setFeedLoading(false);
        setFeedRefreshing(false);
      }
    },
    [feedParams],
  );

  // Single fetch trigger — reacts to feedParams changes (including mount)
  const feedParamsRef = useRef(feedParams);
  useEffect(() => {
    const isParamChange =
      JSON.stringify(feedParams) !== JSON.stringify(feedParamsRef.current);
    feedParamsRef.current = feedParams;
    fetchFeedData(0, isParamChange);
  }, [feedParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(() => {
    showHeader();
    fetchFeedData(0, true);
  }, [fetchFeedData, showHeader]);

  useEffect(() => {
    const unsub = navigation.addListener("tabPress" as any, (event: unknown) => {
      if (!isFocused) return;
      if (isGridView) {
        gridListRef.current?.scrollToOffset({ offset: 0, animated: true });
      } else {
        feedListRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
      // First press on the focused tab is the cheap one — return to the top and
      // stop there. Only a repeat press refetches; see navigation/tabPressIntent.
      if (tabPressIntentOf(event) !== "refresh") return;
      handleRefresh();
    });
    return unsub;
  }, [navigation, isFocused, isGridView, handleRefresh]);

  const handleEndReached = useCallback(() => {
    if (!feedLoadingRef.current && feedHasMore) {
      fetchFeedData(feedPage + 1);
    }
  }, [fetchFeedData, feedHasMore, feedPage]);

  // Prefetch the grid's tiles so they're cached before scrolling into view.
  // Built with the exact URL each tile renders, or the prefetch is a second
  // download nobody displays. Disk only: a memory prefetch decodes every image
  // in the page up front, at full size, with no view to downscale to.
  useEffect(() => {
    if (!isGridView || feedData.length === 0) return;
    const urls: string[] = [];
    feedData.forEach((item, i) => {
      const u = gridImageUri(item, gridTileSize(i, gridM));
      if (u) urls.push(u);
    });
    if (urls.length > 0) Image.prefetch(urls, "disk");
  }, [feedData, isGridView, gridM]);

  // ── Feed-view callbacks ────────────────────────────────────
  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number }) => {
      const offset = info.averageItemLength * info.index;
      feedListRef.current?.scrollToOffset({ offset, animated: false });
      requestAnimationFrame(() => {
        feedListRef.current?.scrollToIndex({ index: info.index, animated: false, viewPosition: 0 });
      });
    },
    [],
  );

  const handleFeedViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ index: number | null }> }) => {
      if (viewableItems.length > 0 && viewableItems[0].index != null) {
        currentVisibleIndex.current = viewableItems[0].index;
      }
      // Dismiss transition overlay once the scroll target is visible
      if (transitionPendingRef.current && scrollTargetIndex.current != null) {
        const targetVisible = viewableItems.some(
          (v) => v.index === scrollTargetIndex.current,
        );
        if (targetVisible) {
          transitionPendingRef.current = false;
          scrollTargetIndex.current = null;
          setTransitionPending(false);
        }
      }
    },
    [],
  );

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  // ── Grid rows (memoised) ───────────────────────────────────
  const gridRows = useMemo(() => buildGridRows(feedData.length), [feedData.length]);
  useWarmVideoViewer(isGridView && feedData.some(item => canOpenPostVideoViewer(item as any)));

  // ── Grid ↔ Feed sync ──────────────────────────────────────
  const handleGridItemPress = useCallback((index: number) => {
    const item = feedData[index];
    if (!item) return;
    const id = item.tokenId ?? item.id;
    if (id != null) {
      const type = resolveContentType(item);
      if ((type === 'video' || type === 'short') && canOpenPostVideoViewer(item as any)) {
        navigation.navigate(ScreenNames.ShortsViewer as any, postVideoViewerParams(item, id));
      } else {
        navigation.navigate(ScreenNames.FeedDetail as any, { postId: String(id) });
      }
    }
  }, [feedData, navigation]);

  // Scroll feed list after grid→feed switch — overlay stays until target is viewable
  useEffect(() => {
    if (!isGridView && pendingScrollIndex.current != null) {
      const idx = pendingScrollIndex.current;
      pendingScrollIndex.current = null;
      const scrollTimer = setTimeout(() => {
        feedListRef.current?.scrollToIndex({ index: idx, animated: false, viewPosition: 0 });
      }, 50);
      // Safety: dismiss overlay after 2s if viewable-check never fires
      const safetyTimer = setTimeout(() => {
        if (transitionPendingRef.current) {
          transitionPendingRef.current = false;
          setTransitionPending(false);
        }
      }, 2000);
      return () => { clearTimeout(scrollTimer); clearTimeout(safetyTimer); };
    }
  }, [isGridView]);

  const toggleViewMode = useCallback(() => {
    if (!isGridView) {
      // Switching back to grid — scroll grid to the currently-visible feed item
      const rowIdx = itemIndexToRowIndex(currentVisibleIndex.current);
      requestAnimationFrame(() => {
        gridListRef.current?.scrollToIndex({ index: rowIdx, animated: false, viewPosition: 0 });
      });
    }
    setIsGridView((prev) => !prev);
    setFilterPanelVisible(false);
    showHeader();
  }, [showHeader, isGridView]);

  // ── Grid-row viewable tracking (for sync back to feed) ─────
  const handleGridViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ item: GridRowData; index: number | null }> }) => {
      if (viewableItems.length > 0) {
        const first = viewableItems[0].item as GridRowData;
        currentVisibleIndex.current = first.startIndex;
      }
    },
    [],
  );

  const gridViewabilityConfig = useRef({ itemVisiblePercentThreshold: 30 }).current;

  // ── Filter handlers ────────────────────────────────────────
  // This screen fetches by hand rather than through react-query, so `feedLoading`
  // is already the honest busy signal — the loader below just needs it held on
  // screen from the tap rather than from the moment the request starts.
  const { active: filterLoaderActive, begin: beginFilterTransition } =
    useFeedFilterTransition(feedLoading);

  const handleFiltersChange = useCallback((newFilters: FeedFilters) => {
    if (
      newFilters.sortBy !== filters.sortBy ||
      newFilters.dateRange !== filters.dateRange
    ) {
      beginFilterTransition();
    }
    setFilters({ ...newFilters, postType: "feed-images", contentAccess: [] });
  }, [filters, beginFilterTransition]);

  const handleFilterPress = useCallback(() => {
    setFilterPanelVisible((prev) => !prev);
  }, []);

  const handleScrollBegin = useCallback(() => {
    if (filterPanelVisible) setFilterPanelVisible(false);
  }, [filterPanelVisible]);

  const handleCategoryPress = useCallback(
    (cat: string) => {
      if (cat === selectedCategory) return;
      beginFilterTransition();
      setSelectedCategory(cat);
      if (cat === "All") setFilters(defaultFilters);
    },
    [selectedCategory, beginFilterTransition],
  );

  // ── Grid row renderer ─────────────────────────────────────
  const renderGridRow = useCallback(
    ({ item }: ListRenderItemInfo<GridRowData>) => (
      <GridRow row={item} data={feedData} onItemPress={handleGridItemPress} m={gridM} />
    ),
    [feedData, handleGridItemPress, gridM],
  );
  const gridItemLayout = useCallback(
    (_data: any, index: number) => getGridItemLayout(gridM, index),
    [gridM],
  );

  const gridKeyExtractor = useCallback((item: GridRowData) => item.key, []);

  // ── Feed item renderer ────────────────────────────────────
  const feedKeyExtractor = useCallback(
    (item: UnifiedFeedItem) => `feed-${item.tokenId ?? item.id}`,
    [],
  );

  const {
    onViewableItemsChanged: onFeedCardViewableItemsChanged,
    isItemVisible,
    isItemAutoplayActive,
    visibilityExtraData,
  } = useFeedCardVisibility(feedKeyExtractor as (item: unknown, index: number) => string);

  // Composed rather than swapped in: this screen already tracks viewable items
  // for its scroll-to-index handoff, and a FlatList may only have one handler.
  const handleFeedViewability = useCallback(
    (payload: any) => {
      onFeedCardViewableItemsChanged(payload);
      handleFeedViewableItemsChanged(payload);
    },
    [onFeedCardViewableItemsChanged, handleFeedViewableItemsChanged],
  );

  const renderFeedItem = useCallback(
    ({ item, index }: ListRenderItemInfo<UnifiedFeedItem>) => (
      // Without isVisible, FeedCard defaults it to true and every windowed row
      // — twenty-plus at the old windowSize — attaches a native video player.
      <FeedCard
        item={item}
        isVisible={isItemVisible(feedKeyExtractor(item))}
        isAutoplayActive={isItemAutoplayActive(feedKeyExtractor(item))}
      />
    ),
    [isItemVisible, isItemAutoplayActive, feedKeyExtractor],
  );

  // ── Grid footer ───────────────────────────────────────────
  const GridFooter = useMemo(() => {
    if (feedLoading && feedData.length > 0) {
      return (
        <View className="items-center py-6">
          <ActivityIndicator size="small" color="rgba(255,255,255,0.4)" />
        </View>
      );
    }
    return null;
  }, [feedLoading, feedData.length]);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <View style={styles.headerClip}>
        <Animated.View style={headerAnimatedStyle} onLayout={onHeaderLayout}>
          <ScreenHeader
            title={t("nav.explore")}
            canGoBack={!isGridView}
            onBackPress={!isGridView ? switchToGrid : undefined}
          />

          {!isGridView && (
            <>
              <View style={styles.filterSection}>
                {categoriesLoading ? (
                  <CategorySelectorSkeleton />
                ) : (
                  <CategorySelector
                    categories={categories}
                    selectedCategory={selectedCategory}
                    onCategoryPress={handleCategoryPress}
                    onFilterPress={handleFilterPress}
                    isFilterOpen={filterPanelVisible}
                  />
                )}
              </View>
              <FeedFilterPanel
                visible={filterPanelVisible}
                filters={filters}
                onFiltersChange={handleFiltersChange}
                hidePostType
                hideContentAccess
              />
            </>
          )}
        </Animated.View>
      </View>

      {!isGridView && (
        <View className="flex-1 px-4">
          <Animated.FlatList
            ref={feedListRef}
            showsVerticalScrollIndicator={false}
            data={feedData}
            keyExtractor={feedKeyExtractor}
            renderItem={renderFeedItem}
            onViewableItemsChanged={handleFeedViewability}
            viewabilityConfig={viewabilityConfig}
            extraData={visibilityExtraData}
            contentContainerStyle={{ paddingBottom: 80 }}
            onScrollToIndexFailed={handleScrollToIndexFailed}
            initialNumToRender={4}
            maxToRenderPerBatch={4}
            windowSize={7}
            removeClippedSubviews={false}
            onScroll={scrollHandler}
            onScrollBeginDrag={handleScrollBegin}
            scrollEventThrottle={16}
            refreshControl={
              <DeHubRefreshControl refreshing={feedRefreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
            }
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.8}
            ListFooterComponent={
              feedLoading && feedData.length > 0 ? (
                <View className="items-center py-6">
                  <DeHubLoader size={32} />
                </View>
              ) : !feedHasMore && feedData.length > 0 ? (
                <View className="px-4 py-6 items-center">
                  <Text className="text-theme-neutrals-400 text-xs">{t("feed.noMoreContent")}</Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              !feedLoading ? (
                <View className="items-center py-10">
                  <Text className="text-theme-neutrals-400 text-sm mb-1">{t("feed.noPostsYet")}</Text>
                  <Text className="text-theme-neutrals-500 text-xs mb-2">{t("feed.pullToRefresh")}</Text>
                </View>
              ) : null
            }
          />

          {/* Covers the list only. The header above it carries the category row
              and filter panel, which stay live while this is up. */}
          {filterLoaderActive && <FeedFilterLoader />}
        </View>
      )}

      {isGridView && (
        <FlatList
          ref={gridListRef}
          data={gridRows}
          keyExtractor={gridKeyExtractor}
          renderItem={renderGridRow}
          getItemLayout={gridItemLayout}
          onViewableItemsChanged={handleGridViewableItemsChanged}
          viewabilityConfig={gridViewabilityConfig}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          windowSize={9}
          contentContainerStyle={{ paddingBottom: 80 }}
          refreshControl={
            <DeHubRefreshControl refreshing={feedRefreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
          }
          onScroll={headerHandleScroll}
          onScrollEndDrag={handleScrollEnd}
          scrollEventThrottle={16}
          onEndReached={handleEndReached}
          onEndReachedThreshold={1.5}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={GridFooter}
          ListEmptyComponent={
            feedLoading ? (
              <GridSkeleton />
            ) : (
              <View className="items-center py-10">
                <Text className="text-theme-neutrals-400 text-sm mb-1">{t("feed.noPostsYet")}</Text>
              </View>
            )
          }
        />
      )}

      <DeHubRefreshMark refreshing={feedRefreshing} />

      {transitionPending && (
        <View style={styles.transitionOverlay}>
          <DeHubLoader size={56} />
        </View>
      )}

      {!isGridView && !transitionPending && (
        <View style={[styles.floatingButtonContainer, { bottom: insets.bottom }]}>
          <TouchableOpacity activeOpacity={0.8} onPress={toggleViewMode} style={styles.floatingButton}>
            <View style={[styles.floatingButtonFill, styles.floatingButtonSurface]}>
              <View style={styles.glassOverlay} />
              <MaterialIcons name="grid-on" size={18} color="#FFFFFF" />
            </View>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  headerClip: {
    overflow: "hidden",
  },
  transitionOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 200,
  },
  filterSection: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  floatingButtonContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 100,
  },
  floatingButton: {
    width: 45,
    height: 45,
    borderRadius: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingButtonFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    overflow: "hidden",
  },
  floatingButtonSurface: {
    backgroundColor: "#101014",
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  multipleImagesIcon: {
    position: "absolute",
    top: 8,
    right: 8,
  },
  iconShadow: {
    textShadowColor: "rgba(0, 0, 0, 0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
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
    backgroundColor: "#262626",
  },
});

export default FeedScreen;
