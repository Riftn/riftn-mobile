import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useUprightWindow } from "../../hooks/useUprightWindow";
/**
 * ShortsCarousel – the "Scroll" rail in the home feed.
 *
 * Mirrors web's home Scroll carousel: this month's most-viewed videos
 * (long-form first) interleaved with this month's most-viewed photo posts
 * that carry a soundtrack. Until its posts arrive the feed shows ShortsRailSeat,
 * the same size, so the posts under it never move.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, FlatList, Platform, type ListRenderItem } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useNavigation } from "@react-navigation/native";
import { useIsFocusedLazy } from "../../hooks/useIsFocusedLazy";
import { useInfiniteQuery } from "@tanstack/react-query";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useUser } from '../../context/AuthContext';
import { useShortsRotation, type ShortsHistoryStore } from '../../hooks/useShortsRotation';
import { shortsBatchCount } from '../../libs/shortsRotation';
import { useHorizontalScrollGuard } from "../../context/PagerGestureContext";
import { getUnifiedFeed, type UnifiedFeedItem } from "../../services/feed.unified.service";
import { steadyPlaybackUrl } from "../../hooks/usePlaybackUrl";
import { preparePostMediaNavigation } from "../../libs/post-media-session";
import { isShortsPhoto } from "../../libs/shortsPhotos";
import { runWhenSettled } from "../../libs/run-when-settled";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { isPoliticsOrWar } from "../../libs/preview-filter";
import type { OpenFrom } from "../../libs/videoOpening";
import ShortsGridCard from "./ShortsGridCard";
import SkeletonBlock from "../Feed/SkeletonBlock";

/** Step out over the feed list's side padding, with no frame around the rail;
 *  the rail's own padding puts the first and last cards back in line with the posts. */
const LIST_GUTTER = 8;
const CARD_WIDTH = 120;
const CARD_HEIGHT = CARD_WIDTH * (16 / 9);
const CARD_GAP = 6;
const RAIL_STYLE = { marginHorizontal: -LIST_GUTTER, marginVertical: 12 };
const RAIL_CONTENT_STYLE = { paddingLeft: LIST_GUTTER, paddingRight: LIST_GUTTER - 6 };
const EMPTY_ITEMS: UnifiedFeedItem[] = [];
const EMPTY_BATCHES: UnifiedFeedItem[][] = [];
let historyWrite = Promise.resolve();
const historyStore: ShortsHistoryStore = {
  read: key => historyWrite.then(() => AsyncStorage.getItem(key)),
  write: (key, value) => {
    historyWrite = historyWrite.catch(() => {}).then(() => AsyncStorage.setItem(key, value));
    return historyWrite;
  },
};

const REDRAW_AFTER_AWAY_MS = 10 * 60 * 1000;

export function useHomeShortsCarousel(enabled: boolean, postCount: number, active: boolean, primaryFeedSettled: boolean) {
  const { shorts: shortsEnabled, shortsPhotos: photosOn, hidePolitics } = useAppPrefs();
  const user = useUser();
  const viewer = user?.walletAddress || user?.id || 'guest';
  const isFocused = useIsFocusedLazy();
  const navigation = useNavigation<any>();
  const onScreen = active && isFocused;
  const [visit, setVisit] = useState(0);
  const previousActive = useRef(onScreen);
  const lastAwayRoute = useRef<string | undefined>(undefined);
  const offsets = useRef(new Map<string, number>());
  const refresh = useCallback(() => {
    offsets.current.clear();
    setVisit(value => value + 1);
  }, []);
  useEffect(() => {
    // Root routes include the Shorts viewer; a viewer return preserves the draw.
    const root = navigation.getParent?.();
    const sync = () => {
      const state = root?.getState?.();
      const route = state?.routes[state.index ?? 0]?.name;
      if (route && route !== ScreenNames.Root) lastAwayRoute.current = route;
    };
    const unsubscribe = root?.addListener?.('state', sync);
    return () => unsubscribe?.();
  }, [navigation]);
  const preserveViewerReturn = useRef(false);
  const onViewerOpen = useCallback(() => { preserveViewerReturn.current = true; }, []);
  // A quick trip away (a profile, a tab, a post) comes back to the same row:
  // redrawing it on every return blanked the tiles and jumped the feed. Only a
  // real absence earns a fresh draw.
  const leftAt = useRef(0);
  useEffect(() => {
    if (onScreen && !previousActive.current) {
      const fromViewer = lastAwayRoute.current
        ? lastAwayRoute.current === ScreenNames.ShortsViewer
        : preserveViewerReturn.current;
      preserveViewerReturn.current = false;
      lastAwayRoute.current = undefined;
      const longAway = leftAt.current > 0 && Date.now() - leftAt.current > REDRAW_AFTER_AWAY_MS;
      if (!fromViewer && longAway) refresh();
    }
    if (!onScreen && previousActive.current) leftAt.current = Date.now();
    previousActive.current = onScreen;
  }, [onScreen, refresh]);

  const visible = enabled && shortsEnabled && onScreen;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!visible || !primaryFeedSettled || ready) return;
    return runWhenSettled(() => setReady(true));
  }, [visible, primaryFeedSettled, ready]);

  // Keep the larger candidate requests out of the first Home load.
  const queryEnabled = visible && ready;
  const videos = useInfiniteQuery({
    queryKey: ['home-shorts-videos', viewer],
    queryFn: ({ pageParam }) => getUnifiedFeed({ postType: 'video', sortBy: 'views', sortOrder: 'desc', range: 'month', limit: 50, page: pageParam, status: 'all' }, { sideRow: true }),
    initialPageParam: 1,
    getNextPageParam: page => page.pagination.hasMore ? page.pagination.page + 1 : undefined,
    enabled: queryEnabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const photos = useInfiniteQuery({
    queryKey: ['home-shorts-photos', viewer],
    queryFn: ({ pageParam }) => getUnifiedFeed({ postType: 'feed-images', search: 'soundtrack', sortBy: 'views', sortOrder: 'desc', range: 'month', limit: 20, page: pageParam, status: 'all' }, { sideRow: true }),
    initialPageParam: 1,
    getNextPageParam: page => page.pagination.hasMore ? page.pagination.page + 1 : undefined,
    enabled: queryEnabled && photosOn,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const publicPost = useHomePostFilter();
  const candidates = useMemo(() => [
    ...(videos.data?.pages.flatMap(page => page.result) ?? EMPTY_ITEMS).filter(item => !item.streamInfo?.isPayPerView),
    ...(photosOn ? photos.data?.pages.flatMap(page => page.result) ?? EMPTY_ITEMS : EMPTY_ITEMS).filter(photo => isShortsPhoto(photo)),
  ].filter(publicPost).filter(item => !hidePolitics || !isPoliticsOrWar(item)), [videos.data, photos.data, photosOn, publicPost, hidePolitics]);
  const count = enabled && shortsEnabled ? shortsBatchCount(postCount) : 0;
  const rotation = useShortsRotation(candidates, count, `${viewer}:${visit}:${hidePolitics}`, `home-shorts-recent:${viewer}`,
    historyStore, queryEnabled && (!!videos.data || videos.isError) && (!photosOn || !!photos.data || photos.isError),
    (!videos.hasNextPage || videos.isError) && (!photosOn || !photos.hasNextPage || photos.isError));
  useEffect(() => {
    if (!queryEnabled || !count || rotation.batches.length >= count) return;
    if (videos.hasNextPage && !videos.isFetching && !videos.isError) void videos.fetchNextPage();
    if (photosOn && photos.hasNextPage && !photos.isFetching && !photos.isError) void photos.fetchNextPage();
  }, [queryEnabled, count, rotation.batches.length, videos.hasNextPage, videos.isFetching, videos.isError,
    videos.fetchNextPage, photos.hasNextPage, photos.isFetching, photos.isError, photos.fetchNextPage, photosOn]);
  return { ...rotation, batches: enabled && shortsEnabled ? rotation.batches : EMPTY_BATCHES,
    // The rail's rows are in the feed from its first frame, empty tiles first.
    holdSeats: enabled && shortsEnabled && rotation.pending, refresh, onViewerOpen, offsets };
}

/** The rail before its posts arrive: same height, same tiles, nothing to tap. */
export const ShortsRailSeat = React.memo(function ShortsRailSeat() {
  const { width } = useUprightWindow();
  const tiles = Math.ceil(width / (CARD_WIDTH + CARD_GAP));
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[RAIL_STYLE, { flexDirection: "row", paddingLeft: LIST_GUTTER, overflow: "hidden" }]}>
      {Array.from({ length: tiles }, (_, i) => (
        <SkeletonBlock key={i} style={{ width: CARD_WIDTH, height: CARD_HEIGHT, borderRadius: 12, marginRight: CARD_GAP }} />
      ))}
    </View>
  );
});

const railItemLayout = (_data: unknown, index: number) => ({
  index,
  length: CARD_WIDTH + CARD_GAP,
  offset: LIST_GUTTER + index * (CARD_WIDTH + CARD_GAP),
});

const ShortsCarousel: React.FC<{
  items: UnifiedFeedItem[];
  onViewerOpen: () => void;
  initialOffset: number;
  onOffset: (offset: number) => void;
}> = ({ items, onViewerOpen, initialOffset, onOffset }) => {
  const navigation = useNavigation<any>();

  const handlePress = useCallback((index: number, from?: OpenFrom) => {
    const item = items[index];
    if (!item) return;
    if (Platform.OS === "android" && item.postType !== "feed-images") {
      // The viewer can inherit an inline feed player already at the end.
      // Prepare that handoff before the viewer starts listening for completion.
      const url = steadyPlaybackUrl({ tokenId: item.tokenId ?? item.id, hlsUrl: item.hlsUrl });
      preparePostMediaNavigation(url, { replayEndingVideo: true });
    }
    onViewerOpen();
    navigation.navigate(ScreenNames.ShortsViewer, {
      initialIndex: index,
      initialItems: items,
      // From page 1: the row is a handful of shorts, and the viewer used to
      // start paging at 2, skipping the 20 most watched behind the row.
      initialPage: 0,
      feedParams: { sortBy: "views" },
      ...(from ? { from, initialThumbnail: from.picture } : null),
    });
  }, [navigation, items, onViewerOpen]);

  const renderItem: ListRenderItem<UnifiedFeedItem> = useCallback(
    ({ item, index }) => (
      <View style={{ marginRight: CARD_GAP }}>
        <ShortsGridCard item={item} index={index} onPress={handlePress} width={CARD_WIDTH} />
      </View>
    ),
    [handlePress],
  );

  const keyExtractor = useCallback((item: UnifiedFeedItem) => String(item.tokenId ?? item.id), []);

  const { width } = useUprightWindow();
  const initialTiles = Math.ceil(width / (CARD_WIDTH + CARD_GAP)) + 1;
  // Keeps a sideways drag on the rail from turning Home's feed tabs.
  const scrollGuard = useHorizontalScrollGuard();
  if (items.length === 0) return null;

  const list = (
    <FlatList
      data={items}
      contentOffset={{ x: initialOffset, y: 0 }}
      onScroll={event => onOffset(event.nativeEvent.contentOffset.x)}
      scrollEventThrottle={32}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      horizontal
      initialNumToRender={initialTiles}
      maxToRenderPerBatch={initialTiles}
      windowSize={3}
      getItemLayout={railItemLayout}
      contentContainerStyle={RAIL_CONTENT_STYLE}
      showsHorizontalScrollIndicator={false}
      nestedScrollEnabled
    />
  );

  return (
    <View style={RAIL_STYLE}>
      {scrollGuard ? <GestureDetector gesture={scrollGuard}>{list}</GestureDetector> : list}
    </View>
  );
};

export default React.memo(ShortsCarousel);
