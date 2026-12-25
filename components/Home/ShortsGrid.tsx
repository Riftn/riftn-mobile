import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { shortsEntryState } from "../../libs/immersiveLayout";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  FlatList,
  Text,
  Pressable,
  NativeSyntheticEvent,
  NativeScrollEvent,
  ViewToken,
} from "react-native";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { useNavigation, useScrollToTop } from "@react-navigation/native";
import { useIsFocusedLazy } from "../../hooks/useIsFocusedLazy";
import ShortsGridCard, { useShortsCardSize, GRID_GAP, shortsPosterUri } from "./ShortsGridCard";
import { brickShape, packBricks, type BrickRow } from "../../libs/shorts-bricks";
import { storedVideoAspect } from "../../libs/video-aspect";
import ShortsGridSkeleton from "./ShortsGridSkeleton";
import Icon from "../ui/Icon";
import { getShortsFeed } from "../../services/feed.unified.service";
import type { UnifiedFeedItem, ShortsFeedParams } from "../../services/feed.unified.service";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useWarmVideoViewer } from "../../navigation/useWarmVideoViewer";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { theme } from "../../theme";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { applyShortOrder, shuffledShortIds, shortsContinuation } from "../../libs/shorts-refresh";
import { flattenFeedPages } from "../../libs/feed-pages";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_TAB_LINE } from "../../theme/minimal";
import { growingPage, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";
import { useWarmAhead } from "../../hooks/useWarmAhead";

export interface ShortsGridHandle {
  scrollToTopAndRefresh: () => void;
  /** Back to the top without a refresh (the lit tab tapped while scrolled down). */
  scrollToTop: () => void;
}

interface ShortsGridProps {
  params?: Partial<ShortsFeedParams>;
  pageSize?: number;
  /** False when this grid is a hidden (kept-mounted) tab — pauses preview videos. */
  autoOpen?: boolean;
  active?: boolean;
  gridRef?: React.MutableRefObject<ShortsGridHandle | null>;
  headerInset?: number;
  /** Reanimated worklet scroll handler — when provided, scroll events stay on the UI thread. */
  scrollHandler?: any;
  onScrollOffset?: (offsetY: number, deltaY: number) => void;
  onScrollEnd?: () => void;
  onScrollBegin?: () => void;
  onRefresh?: () => void;
}

/**
 * Which cell may autoplay right now. Held outside React state so starting or
 * stopping a scroll (which pauses autoplay) re-renders only the one cell that
 * was or will be playing, not renderItem for every mounted cell at the moment
 * the finger starts moving.
 */
function createPlayStore() {
  let current: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: number | null) {
      if (next === current) return;
      current = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => { listeners.delete(l); };
    },
  };
}
type PlayStore = ReturnType<typeof createPlayStore>;

type Frame = { width: number; height: number; wide?: boolean; hero?: boolean; still?: boolean };

const GridCell = memo(function GridCell({ store, item, index, onPress, onUnavailable, frame }: {
  store: PlayStore;
  item: UnifiedFeedItem;
  index: number;
  onPress: (key: string) => void;
  onUnavailable: (key: string) => void;
  frame: Frame;
}) {
  const playing = useSyncExternalStore(store.subscribe, () => store.get() === index);
  // The tile says which post it is, not where it sat: an index can be a row
  // or two out of date (a broken tile above it dropped, a page landing), and
  // the viewer then opened on another post (Requests board).
  const press = useCallback(() => onPress(itemKey(item)), [onPress, item]);
  return <ShortsGridCard item={item} index={index} isVisible={playing} onPress={press} onUnavailable={onUnavailable} frame={frame} />;
});

const itemKey = (item: UnifiedFeedItem) => String(item.tokenId ?? item.id);
const shapeOf = (item: UnifiedFeedItem) => brickShape(item.postType === "feed-images" ? undefined : storedVideoAspect(item.videoInfo));

/** The item a row offers for autoplay: its short, or its full-width video. */
function rowLead(row: BrickRow<UnifiedFeedItem>): UnifiedFeedItem {
  if (row.kind === "pair" || row.kind === "trio") return row.items[0];
  if (row.kind === "stack") return row.tall;
  return row.item;
}

// Animated wrapper so a worklet onScroll runs on the UI thread; cast keeps FlatList generics.
const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

/** Rows still to be drawn when the next page is asked for: a hard flick passes about fifteen. */
const ROWS_AHEAD = 18;

const ShortsGrid: React.FC<ShortsGridProps> = ({
  params,
  pageSize = 20,
  autoOpen = false,
  active = true,
  gridRef,
  headerInset = 0,
  scrollHandler,
  onScrollOffset,
  onScrollEnd,
  onScrollBegin,
  onRefresh: onRefreshProp,
}) => {
  const { t } = useTranslation();
  const [refreshing, setRefreshing] = useState(false);
  const { isMinimal } = useAppTheme();
  const listRef = useRef<FlatList>(null);
  const prevYRef = useRef(0);
  // The Shorts viewer opens as a transparent modal, so Home stays mounted and
  // drawn under it. A grid tile left looping there redrew the window on
  // every one of its frames while the viewer was being swiped.
  const focused = useIsFocusedLazy();

  // Fixed height — see the note in InfiniteVideoFeed. Animating this resized the
  // list's content box on every frame of the header animation, which relaid out
  // the grid mid-scroll and shifted every row below it.
  const topSpacerStyle = useMemo(() => ({ height: headerInset }), [headerInset]);
  // Memoised so the header cell isn't a fresh element (and a fresh measurement)
  // on every list render.
  const listHeader = useMemo(() => <View style={topSpacerStyle} />, [topSpacerStyle]);
  const navigation = useNavigation<any>();
  // The one cell that autoplays. Every visible cell playing its full video
  // meant four to six concurrent streams per screen of grid; the rest show
  // their poster, and the viewer opens on tap anyway.
  //
  // Which cell and whether the list is moving live in refs and go straight to
  // the play store. As state they re-rendered the whole grid and its FlatList
  // on the frame the finger started moving and on every row change in a fling,
  // only for an effect to copy them into the store.
  const [playStore] = useState(createPlayStore);
  const playIndexRef = useRef<number | null>(null);
  const scrollingRef = useRef(false);
  const liveRef = useRef(active && focused);
  const syncPlay = useCallback(() => {
    playStore.set(liveRef.current && !scrollingRef.current ? playIndexRef.current : null);
  }, [playStore]);
  const reading = useRef(false);
  const beginScroll = useCallback(() => {
    reading.current = true;
    scrollingRef.current = true;
    syncPlay();
    onScrollBegin?.();
  }, [onScrollBegin, syncPlay]);
  const endScroll = useCallback(() => {
    scrollingRef.current = false;
    syncPlay();
    onScrollEnd?.();
  }, [onScrollEnd, syncPlay]);

  const scrollLifecycle = useFeedScrollLifecycle(beginScroll, endScroll, active && focused);
  useScrollToTop(listRef);

  // postType is forced rather than inherited from the active tab so this key is
  // identical whether the user sits on "All" or on Shorts. Without it the grid
  // mounts (via tab warm-up) under a postType-less key while HomeScreen
  // prefetches under `postType: "short"` (screens/HomeScreen.tsx:208), so boot
  // fires the same request twice and the warm-up is wasted. Mirrors the
  // existing correct pattern in HomeImageGrid.tsx:231.
  const mergedParams = useMemo(() => ({
    ...(params || {}),
    sortBy: params?.sortBy || "createdAt" as const,
    sortOrder: params?.sortOrder || "desc" as const,
    postType: "short" as const,
  }), [params]);

  // Cached + revalidated by react-query. The backend issues a shuffleSeed on
  // the first page; it rides along in the pageParam so later pages stay
  // consistent with the shuffle order.
  interface ShortsPageParam {
    page: number;
    shuffleSeed?: string;
  }

  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => ["home-shorts", mergedParams, pageSize],
    [mergedParams, pageSize],
  );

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
    queryFn: ({ pageParam }: { pageParam: ShortsPageParam }) => {
      const asked = growingPage(pageParam.page - 1, pageSize);
      return getShortsFeed({
        ...mergedParams,
        limit: asked.limit,
        page: asked.page + 1,
        shuffleSeed: pageParam.shuffleSeed ?? mergedParams.shuffleSeed,
      });
    },
    initialPageParam: { page: 1, shuffleSeed: mergedParams.shuffleSeed } as ShortsPageParam,
    getNextPageParam: (lastPage, allPages, lastPageParam): ShortsPageParam | undefined => {
      if (!lastPage.pagination?.hasMore) return undefined;
      return {
        page: lastPageParam.page + 1,
        shuffleSeed: shortsContinuation(allPages, lastPageParam.shuffleSeed).shuffleSeed,
      };
    },
  });

  // Offset paging repeats rows across the page boundary; keep the first copy.
  const publicPost = useHomePostFilter();
  const items = useMemo(() => {
    const rows = flattenFeedPages<UnifiedFeedItem>(data?.pages ?? [], () => false);
    return mergedParams.followingOnly ? rows : rows.filter(publicPost);
  }, [data, mergedParams.followingOnly, publicPost]);

  // Cards whose media can't load report themselves here so we drop them from the
  // grid — a broken/missing upload shouldn't render as a dead grey cell.
  const [unavailableKeys, setUnavailableKeys] = useState<Set<string>>(new Set());
  const markUnavailable = useCallback((key: string) => {
    setUnavailableKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const displayItems = useMemo(
    () => items.filter((it) => !unavailableKeys.has(String(it.tokenId ?? it.id))),
    [items, unavailableKeys],
  );

  const [refreshOrder, setRefreshOrder] = useState<{ key: string; ids: string[] }>();
  const orderKey = JSON.stringify(queryKey);
  const shapeItems = useMemo(() => refreshOrder?.key === orderKey
    ? applyShortOrder(displayItems, refreshOrder.ids, itemKey)
    : displayItems, [displayItems, refreshOrder, orderKey]);
  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    shapeItems.forEach((it, i) => map.set(itemKey(it), i));
    return map;
  }, [shapeItems]);

  const { initialPage, shuffleSeed } = shortsContinuation(data?.pages ?? [], mergedParams.shuffleSeed, pageSize);
  const endReached = hasNextPage === false;

  // Brick rows: two shorts, a short beside up to three stacked wide clips, or
  // one wide video across the width. The tail waits for the next page so rows
  // already on screen never reshuffle.
  const rows = useMemo(
    () => packBricks(shapeItems, shapeOf, itemKey, endReached),
    [shapeItems, endReached],
  );
  const error = queryError ? (queryError as Error).message || t("copy.3d2301d732a7", { defaultValue: "Failed to load" }) : null;

  const loadMore = useCallback(() => {
    if (initialLoading || loadingMore || refreshing || !hasNextPage) return;
    fetchNextPage().catch(() => {});
  }, [initialLoading, loadingMore, refreshing, hasNextPage, fetchNextPage]);

  const onRefresh = useCallback(async () => {
    onRefreshProp?.();
    setRefreshing(true);
    setUnavailableKeys(new Set());
    try {
      // Drop everything past the first page before refetching. React Query
      // refetches every loaded page of an infinite query, so without this a
      // pull-to-refresh deep into the feed fires one request per loaded page.
      queryClient.setQueryData(queryKey, (old: any) =>
        old?.pages?.length > 1
          ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
          : old,
      );
      // HomeScreen rotates Random's query key. Let that fetch page one
      // instead of also requesting the old seed.
      if (mergedParams.sortBy === "random" && mergedParams.shuffleSeed && onRefreshProp) return;
      const result = await refetch();
      if (result.isSuccess && mergedParams.sortBy === "createdAt" && !mergedParams.followingOnly) {
        const first = result.data.pages[0]?.result ?? [];
        setRefreshOrder({ key: orderKey, ids: shuffledShortIds(first.map(itemKey), shapeItems[0] && itemKey(shapeItems[0])) });
      }
    } finally {
      setRefreshing(false);
    }
  }, [refetch, onRefreshProp, queryClient, queryKey, mergedParams, orderKey, shapeItems]);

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
      const delta = y - prevYRef.current;
      prevYRef.current = y;
      onScrollOffset?.(y, delta);
    },
    [onScrollOffset],
  );

  // Load the viewer screen before the first tap, so opening a short does not
  // wait on the screen's code (the black frame before the picture).
  useWarmVideoViewer(shapeItems.length > 0);

  const posterWidth = useShortsCardSize().width;
  const viewerData = useRef({ shapeItems, mergedParams, shuffleSeed, initialPage, posterWidth });
  viewerData.current = { shapeItems, mergedParams, shuffleSeed, initialPage, posterWidth };
  const handleItemPress = useCallback((key: string) => {
    const current = viewerData.current;
    const tapped = current.shapeItems.find((it) => itemKey(it) === key);
    if (!tapped) return;
    navigation.navigate(ScreenNames.ShortsViewer, {
      initialItemKey: key,
      initialItems: current.shapeItems,
      initialPage: current.initialPage,
      // The tile's own poster is already on disk: the viewer paints it on the
      // first frame and the video fades in over it, instead of a black screen.
      initialThumbnail: shortsPosterUri(tapped, current.posterWidth) || undefined,
      feedParams: { ...current.mergedParams, shuffleSeed: current.shuffleSeed },
    });
  }, [navigation]);

  // Back returns to the grid. Only leaving the tab rearms automatic entry.
  const launched = useRef(false);
  useEffect(() => {
    const entry = shortsEntryState(autoOpen, launched.current, active && focused && shapeItems.length > 0);
    launched.current = entry.launched;
    if (entry.launch) handleItemPress(itemKey(shapeItems[0]));
  }, [autoOpen, active, focused, shapeItems, handleItemPress]);

  const indexByIdRef = useRef(indexById);
  indexByIdRef.current = indexById;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    // Viewability here means (nearly) fully on screen, so the first such cell
    // in reading order is the one most in view.
    // Rows, not tiles: the first row fully in view plays its lead tile.
    let first: ViewToken | null = null;
    for (const v of viewableItems) {
      if (v.isViewable && v.index != null && (first === null || v.index < (first.index ?? Infinity))) first = v;
    }
    const lead = first ? rowLead(first.item as BrickRow<UnifiedFeedItem>) : null;
    // The store ignores a value it already holds.
    playIndexRef.current = lead ? indexByIdRef.current.get(itemKey(lead)) ?? null : null;
    syncPlay();
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 80, minimumViewTime: 150 }).current;

  // Losing or taking focus, or the tab going hidden, pauses or resumes.
  useEffect(() => {
    liveRef.current = active && focused;
    syncPlay();
  }, [syncPlay, active, focused]);

  // Fetch the next posters before they are drawn, so a tile is not still
  // downloading when it scrolls in (late tiles popped in, or sat black).
  const cardWidth = useShortsCardSize().width;
  const posterUri = useCallback((index: number) => shortsPosterUri(shapeItems[index], cardWidth), [shapeItems, cardWidth]);
  const posterReached = useWarmAhead(shapeItems.length, posterUri);

  const tallHeight = cardWidth * (16 / 9);
  const fullWidth = cardWidth * 2 + GRID_GAP;
  const heroHeight = fullWidth * (9 / 16);

  // One frame object per tile shape. A tile's memo compares its frame by
  // identity, so a new object for each row drew every tile on screen again
  // whenever the list re-rendered (each time the page lost or took focus).
  const frames = useMemo(() => new Map<string, Frame>(), []);
  const frameOf = useCallback((frame: Frame): Frame => {
    const key = `${frame.width}x${frame.height}${frame.wide ? "w" : ""}${frame.hero ? "h" : ""}${frame.still ? "s" : ""}`;
    const known = frames.get(key);
    if (known) return known;
    frames.set(key, frame);
    return frame;
  }, [frames]);

  const rowDrawn = useAskAhead(rows.length, loadMore, ROWS_AHEAD);
  const renderItem = useCallback(
    ({ item: row, index: place }: { item: BrickRow<UnifiedFeedItem>; index: number }) => {
      // Opening the tab asks for what fills it. The rest once a finger moves it.
      if (reading.current) rowDrawn(place);
      const lead = "items" in row ? row.items[0] : row.kind === "stack" ? row.tall : row.item;
      posterReached(indexById.get(itemKey(lead)) ?? 0);
      const cell = (it: UnifiedFeedItem, shape: Frame) => (
        <GridCell
          key={itemKey(it)}
          store={playStore}
          item={it}
          index={indexById.get(itemKey(it)) ?? 0}
          onPress={handleItemPress}
          onUnavailable={markUnavailable}
          frame={frameOf(shape)}
        />
      );
      if (row.kind === "hero") {
        return cell(row.item, { width: fullWidth, height: heroHeight, wide: true, hero: true });
      }
      if (row.kind === "pair") {
        return (
          <View style={{ flexDirection: "row", gap: GRID_GAP }}>
            {row.items.map((it) => cell(it, { width: cardWidth, height: tallHeight }))}
          </View>
        );
      }
      if (row.kind === "trio") {
        const third = (fullWidth - GRID_GAP * 2) / 3;
        return (
          <View style={{ flexDirection: "row", gap: GRID_GAP }}>
            {row.items.map((it) => cell(it, { width: third, height: third * (16 / 9) }))}
          </View>
        );
      }
      if (row.kind === "single") {
        // Only ever the one short in the list: full width, never half a row.
        return cell(row.item, { width: fullWidth, height: heroHeight, wide: true, hero: true });
      }
      // Stacked wide clips share the short's height; posters only, so a row
      // never runs more than the one preview the grid allows.
      const stackHeight = (tallHeight - GRID_GAP * (row.wides.length - 1)) / row.wides.length;
      const stack = (
        <View key="stack" style={{ width: cardWidth, gap: GRID_GAP }}>
          {row.wides.map((it) => cell(it, { width: cardWidth, height: stackHeight, wide: true, still: true }))}
        </View>
      );
      const tall = cell(row.tall, { width: cardWidth, height: tallHeight });
      return (
        <View style={{ flexDirection: "row", gap: GRID_GAP }}>
          {row.tallSide === "left" ? <>{tall}{stack}</> : <>{stack}{tall}</>}
        </View>
      );
    },
    [handleItemPress, markUnavailable, playStore, indexById, cardWidth, tallHeight, fullWidth, heroHeight, frameOf, rowDrawn, posterReached],
  );

  const keyExtractor = useCallback((row: BrickRow<UnifiedFeedItem>) => row.key, []);

  if (initialLoading) {
    return (
      <View className="flex-1 px-2">
        {/* Same spacer the list carries in its ListHeaderComponent — without it
            the placeholder renders behind the collapsible header. */}
        <View style={topSpacerStyle} />
        <ShortsGridSkeleton />
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View className="flex-1 items-center justify-center px-4">
        <Text className="text-theme-neutrals-200 mb-4">{error}</Text>
        <Pressable
          onPress={() => refetch()}
          className={isMinimal ? "px-5 py-2 border" : "px-5 py-2 rounded-xl bg-theme-neutrals-700"}
          // Minimal: outline only, no fill.
          style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
        >
          <Text className="text-theme-neutrals-50 font-medium">{t("common.retry")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View className="flex-1 px-2">
      <AnimatedFlatList
        ref={listRef}
        data={rows}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        // paddingBottom was missing entirely, so the last row of shorts sat
        // permanently under the floating nav pill — unreadable and untappable,
        // and it left bright video hard against the pill's edge, which is what
        // made the glass there look like it had lost its blur.
        contentContainerStyle={{
          paddingTop: 4,
          paddingBottom: TAB_BAR_CONTENT_INSET,
          gap: GRID_GAP,
        }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={2}
        windowSize={9}
        removeClippedSubviews={false}
        onEndReached={loadMore}
        onEndReachedThreshold={PAGE_LEAD}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onScroll={scrollHandler ?? handleScroll}
        onScrollBeginDrag={scrollLifecycle.begin}
        onScrollEndDrag={scrollLifecycle.endDrag}
        onMomentumScrollBegin={scrollLifecycle.momentumBegin}
        onMomentumScrollEnd={scrollLifecycle.momentumEnd}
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
              <Text className="text-theme-neutrals-400 text-xs">{t("feed.noMoreShorts")}</Text>
            </View>
          ) : null
        }
        ListEmptyComponent={
          !initialLoading && !loadingMore ? (
            <View className="flex-1 items-center justify-center py-20">
              <Icon name="Film" size={48} color="#555" />
              <Text className="text-theme-neutrals-400 text-sm mt-4">{t("feed.noShortsFound")}</Text>
            </View>
          ) : null
        }
      />
      <DeHubRefreshMark pill={active} refreshing={refreshing} topInset={headerInset} />
    </View>
  );
};

// Kept mounted as one of Home's six pager pages — see InfiniteVideoFeed's note.
export default memo(ShortsGrid);
