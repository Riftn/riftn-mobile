import { useHomePostFilter } from '../../hooks/useHomePostFilter';
import { spaceMusicArtists } from "../Home/spaceMusicArtists";
import { MenuViewport } from "../Chat/MenuViewport";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { createFeedVisibilityStore, useRowVisibility, type FeedVisibilityStore } from "../../libs/feedVisibility";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../hooks/useSearchFieldMaterial';
/**
 * MusicFeed — the Audio tab
 * =========================
 * Until now this tab was a plain vertical list of `feed-audio` posts, which is
 * why it read as "just voice recordings". Web's Music feed is a browse surface:
 * sub-tabs across the top and, under All, a shelf each for music videos, radio
 * stations, audio uploads and live stages. This is that, for the phone.
 *
 * Everything is one `Animated.FlatList` so the collapsing header keeps working
 * — HomeScreen drives it from a worklet scroll handler, and a second scroll
 * container inside the page would leave the header stuck. The sub-tab row rides
 * in the list header rather than pinned, for the same reason.
 *
 * Two deliberate differences from web, both bugs there rather than choices:
 *
 * - **Audio uploads are fetched as `feed-audio` only.** Web also asks for
 *   `postType: 'audio'`, which the API does not recognise — and an unrecognised
 *   post type gets an *unfiltered* feed back, so that shelf is quietly padded
 *   with the whole feed.
 * - **The radio shelf is two requests, not ten.** See libs/radio-browser.
 *
 * @module components/Music/MusicFeed
 */

import { isVisibleInMusic } from "./music-curation";
import { fetchMusicVideoChart, MUSIC_VIDEO_CHART_SORTS, type MusicVideoChartSort } from "./music-video-chart";
import { formatCompactNumber, resolveViewCount } from "../../libs/numbers.util";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";

import Icon, { type IconName } from "../ui/Icon";
import CompactVideoCard from "../Home/CompactVideoCard";
import FeedCard from "../Home/FeedCard";
import GlassIndicator from "../ui/GlassIndicator";
import { useAppTheme } from "../../context/ThemeContext";
import RadioStationCard from "./RadioStationCard";
import { RadioFavoritesRow } from "./RadioFavorites";
import { FEED_SIDE } from "../Home/feedLayout";
import StagesChart from "./StagesChart";
import TalksChart from "./TalksChart";
import { useStages } from "../../context/StageContext";
import { isTalk } from "../../libs/music-talks";
import ChartShelf, { type ChartShelfRow } from "./ChartShelf";
import { useChartSearch } from "../../hooks/useChartSearch";
import RadioStage from "./RadioStage";
import { useHorizontalScrollGuard } from "../../context/PagerGestureContext";
import { useRouteBusy } from "../../context/RouteBusyContext";
import { useUser } from "../../context/AuthContext";
import { getNFTs, type GetNFTsResult } from "../../services/nft.service";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { MUSIC_SEARCH_SIZE, searchRadio } from "../../libs/music-search";
import {
  RADIO_GENRES,
  getCuratedCarouselStations,
  getPrimaryTags,
  getTopStations,
  getStationsByGenre,
  searchStations,
  type RadioGenreId,
  type RadioStation,
} from "../../libs/radio-browser";
import { stationLogo } from "../../libs/radio-logo";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { getImageUrl } from "../../libs/misc";
import { useTranslation } from "react-i18next";
import { growingPage, PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";
import PageContentSkeleton from "../common/PageContentSkeleton";
import CompactVideoCardSkeleton from "../Home/CompactVideoCardSkeleton";
import { SceneGlass } from "../page/tileGlass";
import LoadErrorState from "../ui/LoadErrorState";
import { PageEmpty, useSideGap } from "../page/PageKit";

const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

type MusicSubTab = "all" | "talks" | "tracks" | "videos" | "radio" | "stages";

// Same six, in web's order, so the tab you reach for is where you left it.
// Labels are i18n keys, resolved at render time.
const SUB_TABS: { value: MusicSubTab; label: string; icon: IconName }[] = [
  { value: "all", label: "music.all", icon: "Music" },
  { value: "talks", label: "music.talks", icon: "Mic" },
  { value: "tracks", label: "music.tracks", icon: "Disc3" },
  { value: "videos", label: "music.videos", icon: "Play" },
  { value: "radio", label: "music.radio", icon: "Radio" },
  { value: "stages", label: "nav.stages", icon: "Mic" },
];

/** Shelves rendered under All, in web's order. */
type Shelf = "videos" | "radio" | "audio" | "stages";
const ALL_SHELVES: Shelf[] = ["audio", "videos", "radio", "stages"];

/** The list keys of the shelves whose picked post plays in place (see renderShelf). */
const PLAYING_SHELF_KEYS: ReadonlySet<string> = new Set(["shelf-audio", "shelf-videos", "shelf-talks"]);

const CAROUSEL_PAGE_SIZE = 12;
// How many matches a chart search pulls from its whole zone.
const CHART_SEARCH_SIZE = MUSIC_SEARCH_SIZE;
// Rows on the video tab's first pages; later ones are bigger. Ten were less
// than two screens, so the first flick ran out of them.
const VIDEOS_PAGE_SIZE = 30;
/** Video rows still to be drawn when the next page is asked for. */
const VIDEO_ROWS_AHEAD = 24;

export interface MusicFeedHandle {
  /** Tapping the logo goes to the top, the same as every other feed. */
  scrollToTop: () => void;
}

export interface MusicFeedProps {
  active?: boolean;
  headerInset?: number;
  scrollHandler?: any;
  onScrollBegin?: () => void;
  onScrollEnd?: () => void;
  onRefresh?: () => void;
  feedRef?: React.MutableRefObject<MusicFeedHandle | null>;
}

// ── Shelves ─────────────────────────────────────────────────────────────────

/**
 * Wraps a horizontally-scrolling child so it blocks Home's page-turn gesture
 * while it is scrolling. Same job HorizontalShelf does for itself, for the
 * chrome rows that are not shelves.
 */
const GuardedRow: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const scrollGuard = useHorizontalScrollGuard();
  return scrollGuard ? <GestureDetector gesture={scrollGuard}>{children}</GestureDetector> : children;
};

// ── The tab ─────────────────────────────────────────────────────────────────

const MusicFeed: React.FC<MusicFeedProps> = ({
  active = true,
  headerInset = 0,
  scrollHandler,
  onScrollBegin,
  onScrollEnd,
  onRefresh,
  feedRef,
}) => {
  const scroller = useAppTheme().theme === "scroller", side = useSideGap();
  const reading = useRef(false);
  const beginScroll = useCallback(() => {
    reading.current = true;
    onScrollBegin?.();
  }, [onScrollBegin]);
  const scrollLifecycle = useFeedScrollLifecycle(beginScroll, onScrollEnd, active);
  const { t } = useTranslation();
  const listRef = useRef<FlatList<any> | null>(null);
  const toTop = useCallback(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), []);
  useEffect(() => {
    if (!feedRef) return;
    feedRef.current = { scrollToTop: toTop };
    return () => {
      feedRef.current = null;
    };
  }, [feedRef, toTop]);

  const [tab, setTab] = useState<MusicSubTab>("all");
  const [chartSort, setChartSort] = useState<'trending' | 'popular' | 'new'>('trending');
  const [videoChartSort, setVideoChartSort] = useState<MusicVideoChartSort>('views');
  const [audioSearch, setAudioSearch] = useState("");
  const [videoSearch, setVideoSearch] = useState("");
  const [shelfVisibility] = useState(() => createFeedVisibilityStore(active, Platform.OS === "android"));
  useEffect(() => {
    shelfVisibility.setLive(active);
    return () => shelfVisibility.setLive(false);
  }, [active, shelfVisibility]);
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 10, minimumViewTime: 150 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ key: string }> }) => {
    // Only the selected players need to hear about a shelf crossing the viewport.
    const next = new Set<string>();
    for (const item of viewableItems) if (PLAYING_SHELF_KEYS.has(item.key)) next.add(item.key);
    shelfVisibility.update(next, null);
  }).current;
  const [genre, setGenre] = useState<RadioGenreId>("top");
  const [search, setSearch] = useSurfaceDraft("components/Music/MusicFeed.tsx:search", "");
  const searchMaterial = useSearchFieldMaterial();
  const debouncedSearch = useDebouncedValue(search, 300);
  // Just the account: the full auth context changes for much more than that.
  const user = useUser();
  const address = user?.walletAddress || user?.address || undefined;

  const isSearchingRadio = debouncedSearch.trim().length > 0;

  // ── Data ──────────────────────────────────────────────────────────────────

  const publicPost = useHomePostFilter();
  const { data: audioUploads = [], isLoading: loadingAudio, isLoadingError: audioFailed, refetch: refetchAudio } = useQuery({
    select: rows => rows.filter(publicPost).filter(row => !isTalk(row)),
    queryKey: ["music-audio-uploads", address, chartSort],
    queryFn: async () => {
      const res = await getNFTs({
        postType: "feed-audio",
        unit: CAROUSEL_PAGE_SIZE,
        sortMode: chartSort,
        address,
      });
      return (res.result || []).filter(isVisibleInMusic);
    },
    staleTime: 5 * 60_000,
  });

  // On its own page the opening shape stays until the first chart is here.
  useRouteBusy(loadingAudio);

  // Music video charts, ranked on the server (same orders as web).
  const { data: videoChart = [], isLoading: loadingVideoChart, isLoadingError: videoChartFailed, refetch: refetchVideoChart } = useQuery({
    select: rows => rows.filter(publicPost),
    queryKey: ["music-video-chart", address, videoChartSort],
    queryFn: async () => (await fetchMusicVideoChart(videoChartSort, address)).filter(isVisibleInMusic),
    staleTime: 5 * 60_000,
  });

  // Chart searches reach every audio upload and music video, not just the chart.
  const audioFound = useChartSearch("audio", audioSearch, async query =>
    ((await getNFTs({ postType: "feed-audio", search: query, unit: CHART_SEARCH_SIZE, sortMode: "trending", address })).result || []).filter(row => isVisibleInMusic(row) && !isTalk(row)));
  const videoFound = useChartSearch("music-videos", videoSearch, async query =>
    ((await getNFTs({ category: "Music", postType: "video", search: query, unit: CHART_SEARCH_SIZE, sortMode: "trending", address })).result || []).filter(isVisibleInMusic));

  const { data: curatedStations = [], isLoadingError: curatedFailed, refetch: refetchCurated } = useQuery({
    queryKey: ["radio-stations-curated"],
    queryFn: () => getCuratedCarouselStations(),
    staleTime: 10 * 60_000,
  });

  const { data: genreStations = [], isLoading: loadingGenre, isLoadingError: genreFailed, refetch: refetchGenre } = useQuery({
    queryKey: ["radio-stations", genre],
    queryFn: () => getStationsByGenre(genre, 50),
    enabled: tab === "radio" && !isSearchingRadio,
    staleTime: 5 * 60_000,
  });

  const { data: searchedStations = [], isLoading: loadingSearch, isLoadingError: searchFailed, refetch: refetchSearch } = useQuery({
    queryKey: ["radio-search", debouncedSearch],
    queryFn: () => searchStations(debouncedSearch.trim(), 50),
    enabled: tab === "radio" && isSearchingRadio,
    staleTime: 2 * 60_000,
  });

  const musicVideos = useInfiniteQuery({
    queryKey: ["music-videos-infinite", address],
    enabled: tab === "videos",
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const asked = growingPage(pageParam as number, VIDEOS_PAGE_SIZE);
      const res = await getNFTs({
        category: "Music",
        postType: "video",
        unit: asked.limit,
        page: asked.page,
        sortMode: "new",
        address,
      });
      return { items: res.result || [], page: pageParam as number };
    },
    getNextPageParam: (last) =>
      last.items.length >= growingPage(last.page, VIDEOS_PAGE_SIZE).limit ? last.page + 1 : undefined,
    staleTime: 5 * 60_000,
  });

  const videoItems = useMemo(
    () => musicVideos.data?.pages.flatMap((p) => spaceMusicArtists(p.items.filter(isVisibleInMusic).filter(publicPost))) ?? [],
    [musicVideos.data, publicPost],
  );

  const stations: RadioStation[] = isSearchingRadio ? searchedStations : genreStations;
  const loadingStations = isSearchingRadio ? loadingSearch : loadingGenre;
  const retryStations = isSearchingRadio ? (searchFailed ? refetchSearch : undefined) : genreFailed ? refetchGenre : undefined;

  // Pull-to-refresh has to invalidate this page's own queries. HomeScreen's
  // handler only re-seeds the shuffle for the feed lists, which this page is
  // not one of — wired to that alone, the spinner would run and nothing behind
  // it would change.
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    onRefresh?.();
    try {
      await queryClient.invalidateQueries({
        predicate: (q) => {
          const key = String(q.queryKey?.[0] ?? "");
          return key.startsWith("music-") || key.startsWith("radio-");
        },
      });
    } finally {
      setRefreshing(false);
    }
  }, [queryClient, onRefresh]);

  // ── List content per tab ──────────────────────────────────────────────────

  const videoRow = useCallback((item: GetNFTsResult, index: number): ChartShelfRow => {
    const creator = (item as any).minterDisplayName || (item as any).minterUsername || (item as any).mintername || "";
    const views = resolveViewCount(item);
    const rawThumb = (item as any).thumbnail || item.thumbnailUrl || item.imageUrl || "";
    return {
      id: String(item.tokenId ?? item.id ?? index),
      artist: item.minter || item.minterUsername || item.mintername,
      title: item.name || (item as any).title || "",
      subtitle: [creator, views ? t("music.viewsCount", { count: views, views: formatCompactNumber(views) }) : ""].filter(Boolean).join(" · "),
      thumb: rawThumb ? getImageUrl(rawThumb, 160) : undefined,
      trailing: chartDuration(item.videoDuration),
    };
  }, [t]);
  const audioRow = useCallback((item: GetNFTsResult, index: number): ChartShelfRow => ({
    id: String(item.tokenId ?? item.id ?? index),
    artist: item.minter || item.minterUsername || item.mintername,
    // Web's mapNFTToVideoItem: a post with no name is titled by its caption's first line.
    title: item.name?.trim() || (item as any).title || (item as any).description?.split("\n")[0] || "",
    subtitle: (item as any).minterDisplayName || (item as any).minterUsername || (item as any).mintername || "",
    trailing: chartDuration((item as any).audioDuration || item.videoDuration),
  }), []);

  const renderShelf = useCallback(
    (shelf: Shelf, full = false) => {
      switch (shelf) {
        case "videos":
          return (
            <ChartShelf
              compact
              icon="Play"
              title={t("music.musicVideos")}
              sorts={MUSIC_VIDEO_CHART_SORTS.map(option => ({ value: option.value, label: t(option.key, { defaultValue: option.fallback }) }))}
              sort={videoChartSort}
              onSort={setVideoChartSort}
              rows={videoChart.map(videoRow)}
              search={videoSearch}
              onSearchChange={setVideoSearch}
              moreRows={videoFound.items.map(videoRow)}
              searchingMore={videoFound.isSearching}
              loading={loadingVideoChart}
              onRetry={videoChartFailed ? refetchVideoChart : undefined}
              emptyText={t("music.noMusicVideos")}
              thumbs="wide"
              renderSelected={id => {
                const item = videoChart.find((nft, index) => String(nft.tokenId ?? nft.id ?? index) === id)
                  || videoFound.items.find((nft, index) => String(nft.tokenId ?? nft.id ?? index) === id);
                return item ? <DeskPost nft={item} store={shelfVisibility} shelfKey="shelf-videos" active={active} songSwitch /> : null;
              }}
            />
          );
        case "radio":
          return (
            <View>
              <RadioFavoritesRow style={styles.favorites} inset={side} />
              <RadioChart curated={curatedStations} onRetryPicks={curatedFailed ? refetchCurated : undefined} />
            </View>
          );
        case "audio":
          return (
            <ChartShelf
              compact
              minimise
              full={full}
              onPick={full ? toTop : undefined}
              icon="Disc3"
              title={t("music.audioUploads")}
              sorts={[
                { value: "trending", label: t("music.mostPlayed", { defaultValue: "Most played" }) },
                { value: "popular", label: t("music.mostLiked", { defaultValue: "Most liked" }) },
                { value: "new", label: t("music.mostRecent", { defaultValue: "Most recent" }) },
              ]}
              sort={chartSort}
              onSort={setChartSort}
              rows={audioUploads.map(audioRow)}
              search={audioSearch}
              onSearchChange={setAudioSearch}
              moreRows={audioFound.items.map(audioRow)}
              searchingMore={audioFound.isSearching}
              loading={loadingAudio}
              onRetry={audioFailed ? refetchAudio : undefined}
              emptyText={t("music.noAudioUploads")}
              renderSelected={(id, { folded }) => {
                const item = audioUploads.find((nft, index) => String(nft.tokenId ?? nft.id ?? index) === id)
                  || audioFound.items.find((nft, index) => String(nft.tokenId ?? nft.id ?? index) === id);
                return item ? <DeskPost nft={item} store={shelfVisibility} shelfKey="shelf-audio" active={active && !folded} /> : null;
              }}
            />
          );
        case "stages":
          return <StagesChart />;
      }
    },
    [curatedStations, curatedFailed, refetchCurated, audioUploads, loadingAudio, audioFailed, refetchAudio, videoChartFailed, refetchVideoChart, active, shelfVisibility, chartSort, videoChart, loadingVideoChart, videoChartSort, t, toTop,
      audioSearch, audioFound, videoSearch, videoFound, audioRow, videoRow],
  );

  const { hasNextPage: moreVideos, isFetchingNextPage: videosComing, fetchNextPage: nextVideos } = musicVideos;
  const askVideos = useCallback(() => {
    if (moreVideos && !videosComing) void nextVideos();
  }, [moreVideos, videosComing, nextVideos]);
  const videoDrawn = useAskAhead(videoItems.length, askVideos, VIDEO_ROWS_AHEAD);

  // Finished stages are listed under Talks; All shows the ones on now or coming up.
  const { liveSpaces, scheduledSpaces } = useStages();
  const stagesOn = liveSpaces.length + scheduledSpaces.length > 0;
  const renderTalk = useCallback((post: GetNFTsResult, folded: boolean) => (
    <DeskPost nft={post} store={shelfVisibility} shelfKey="shelf-talks" active={active && !folded} />
  ), [shelfVisibility, active]);

  const { data, renderItem, keyExtractor } = useMemo(() => {
    switch (tab) {
      case "all":
        return {
          data: (stagesOn ? ALL_SHELVES : ALL_SHELVES.filter(shelf => shelf !== "stages")) as any[],
          keyExtractor: (item: any) => `shelf-${item}`,
          renderItem: ({ item }: ListRenderItemInfo<any>) => renderShelf(item as Shelf),
        };
      case "videos":
        return {
          data: videoItems as any[],
          keyExtractor: (item: any, i: number) => String(item.tokenId ?? item.id ?? i),
          renderItem: ({ item, index }: ListRenderItemInfo<any>) => {
            // Opening the tab asks for one page. The rest once a finger moves it.
            if (reading.current) videoDrawn(index);
            return <CompactVideoCard nft={item} showCreator />;
          },
        };
      case "radio":
        return {
          data: stations as any[],
          keyExtractor: (item: any) => item.stationuuid,
          renderItem: ({ item }: ListRenderItemInfo<any>) => (
            <View style={[styles.rowWrap, { paddingHorizontal: side }]}>
              <RadioStationCard station={item} variant="row" />
            </View>
          ),
        };
      case "talks":
        return {
          data: ["talks"] as any[],
          keyExtractor: () => "shelf-talks",
          renderItem: () => <TalksChart full onPick={toTop} renderPost={renderTalk} />,
        };
      case "stages":
        return {
          data: ["stages"] as any[],
          keyExtractor: () => "stages",
          renderItem: () => <StagesChart full onPick={toTop} />,
        };
      // Tracks is the audio chart on its own. The key matches All's audio
      // shelf, so the selected track plays when it is on screen.
      case "tracks":
        return {
          data: ["audio"] as any[],
          keyExtractor: () => "shelf-audio",
          renderItem: () => renderShelf("audio", true),
        };
      default:
        return { data: [] as any[], keyExtractor: (_: any, i: number) => String(i), renderItem: () => null };
    }
  }, [tab, videoItems, stations, renderShelf, videoDrawn, side, stagesOn, renderTalk]);

  const listHeader = useMemo(
    () => (
      <View>
        {/* Mirrors the spacer every other feed uses so content starts below the
            collapsing header rather than under it. */}
        <View style={{ height: headerInset }} />

        {/* Guarded like the shelves: these rows overflow the screen, and a drag
            along them would otherwise turn the feed page instead. */}
        <GuardedRow>
        <FlatList
          data={SUB_TABS}
          keyExtractor={(t) => t.value}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.subTabRow, side > FEED_SIDE && { paddingHorizontal: side }, scroller && styles.scrollerTabRow]}
          renderItem={({ item }) => {
            const active = tab === item.value;
            return (
              <TouchableOpacity
                onPress={() => setTab(item.value)}
                style={[styles.subTab, scroller && styles.scrollerTab]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(item.label)}
              >
                {/* Web: one GlassIndicator under the picked tab, the rest bare text. */}
                {active && (scroller ? <View pointerEvents="none" style={styles.scrollerTabLine} /> : <GlassIndicator borderRadius={8} />)}
                {scroller ? null : <Icon
                  name={item.icon}
                  size={14}
                  color={active ? "#FFFFFF" : SUB_TAB_IDLE}
                />}
                <Text style={[styles.subTabText, scroller && styles.scrollerTabText, active && styles.subTabTextOn]}>
                  {t(item.label)}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
        </GuardedRow>

        {tab === "radio" && (
          <View style={styles.radioChrome}>
            <View style={[styles.searchWrap, { marginHorizontal: side }, searchMaterial.surface]}>
              <SceneGlass />
              <Icon name="Search" size={15} color="rgba(255,255,255,0.4)" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("music.searchRadio")}
                placeholderTextColor="rgba(255,255,255,0.35)"
                style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
                onFocus={searchMaterial.onFocus}
                onBlur={searchMaterial.onBlur}
                returnKeyType="search"
                autoCorrect={false}
              />
              {search.length > 0 && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")} onPress={() => setSearch.complete(search, "")} hitSlop={8}>
                  <Icon name="X" size={15} color="rgba(255,255,255,0.4)" />
                </TouchableOpacity>
              )}
            </View>

            {!isSearchingRadio && (
              <GuardedRow>
              <FlatList
                data={RADIO_GENRES as unknown as { id: RadioGenreId; label: string }[]}
                keyExtractor={(g) => g.id}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.genreRow, { paddingHorizontal: side }]}
                renderItem={({ item }) => {
                  const active = genre === item.id;
                  return (
                    <TouchableOpacity
                      onPress={() => setGenre(item.id)}
                      style={[styles.genrePill, active && styles.genrePillOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.genreText, active && styles.genreTextOn]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
              </GuardedRow>
            )}

            {/* Hearted stations first; hidden while searching and until the first heart. */}
            {!isSearchingRadio && <RadioFavoritesRow style={styles.favorites} inset={side} />}
          </View>
        )}
      </View>
    ),
    [headerInset, tab, search, genre, isSearchingRadio, t, setSearch],
  );

  const listEmpty = useMemo(() => {
    if (tab === "radio") {
      if (loadingStations) return <PageContentSkeleton section count={8} style={styles.waiting} />;
      if (retryStations) return <LoadErrorState compact onRetry={retryStations} />;
      return (
        <PageEmpty
          icon={isSearchingRadio ? "search" : "audio"}
          title={isSearchingRadio ? t("music.noStationsFound") : t("music.noStationsAvailable")}
        />
      );
    }
    if (tab === "videos") {
      if (musicVideos.isLoading) return <View>{[0, 1, 2, 3, 4, 5].map((row) => <CompactVideoCardSkeleton key={row} />)}</View>;
      if (musicVideos.isLoadingError) return <LoadErrorState compact onRetry={musicVideos.refetch} />;
      return (
        <PageEmpty icon="videos" title={t("music.noMusicVideos")} />
      );
    }
    return null;
  }, [tab, loadingStations, retryStations, isSearchingRadio, musicVideos.isLoading, musicVideos.isLoadingError, musicVideos.refetch, t]);

  return (
    <View style={{ flex: 1 }}>
      <MenuViewport>
      <AnimatedFlatList
      ref={listRef as any}
      data={data}
      keyExtractor={keyExtractor as any}
      renderItem={renderItem as any}
      viewabilityConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={listEmpty}
      ListFooterComponent={
        tab === "videos" && musicVideos.isFetchingNextPage ? (
          <ActivityIndicator style={styles.loader} color="#FFFFFF" />
        ) : null
      }
      onEndReached={tab === "videos" ? askVideos : undefined}
      onEndReachedThreshold={PAGE_LEAD}
      // Long only as the video tab: four screens of rows each way, not ten.
      windowSize={tab === "videos" ? 9 : undefined}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      onScroll={scrollHandler}
      onScrollBeginDrag={scrollLifecycle.begin}
      onScrollEndDrag={scrollLifecycle.endDrag}
      onMomentumScrollBegin={scrollLifecycle.momentumBegin}
      onMomentumScrollEnd={scrollLifecycle.momentumEnd}
      // See InfiniteVideoFeed: 16 is below Android's 17ms throttle floor.
      scrollEventThrottle={scrollHandler ? 16 : 24}
      refreshControl={
        <DeHubRefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor="#FFFFFF"
          progressViewOffset={headerInset}
        />
      }
      />
      </MenuViewport>
      <DeHubRefreshMark pill={active} refreshing={refreshing} topInset={headerInset} />
    </View>
  );
};

/** Web's `text-zinc-500` on idle sub-tabs. */
const SUB_TAB_IDLE = "#71717a";

/** Web's formatDuration: 6:42, 1:02:03; nothing when unknown. */
function chartDuration(seconds?: number | null): string | undefined {
  if (!seconds || !Number.isFinite(seconds)) return undefined;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = Math.floor(seconds % 60).toString().padStart(2, "0");
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * The picked track or music video: the same post card as the feed, minus its
 * bento and action bar, like web's `<VideoCard hideActions />` in the chart.
 */
/** Song or Video for music videos, kept for the session like a music app's switch. */
let lastMusicVideoMode: "song" | "video" = "video";

const DeskPost: React.FC<{
  nft: GetNFTsResult;
  store: FeedVisibilityStore;
  shelfKey: string;
  active: boolean;
  /** Music videos: a small Song / Video switch over the one player (same position, one sound). */
  songSwitch?: boolean;
}> = ({ nft, store, shelfKey, active, songSwitch = false }) => {
  const { t } = useTranslation();
  const { isVisible } = useRowVisibility(store, shelfKey);
  const playing = active && isVisible;
  const [mode, setMode] = useState(lastMusicVideoMode);
  const choose = (next: "song" | "video") => { lastMusicVideoMode = next; setMode(next); };
  const card = <FeedCard item={nft as unknown as UnifiedFeedItem} desk isVisible={playing} isAutoplayActive={playing} songMode={songSwitch && mode === "song"} />;
  if (!songSwitch) return card;
  const options = [
    { value: "song" as const, label: t("music.modeSong", { defaultValue: "Song" }) },
    { value: "video" as const, label: t("music.modeVideo", { defaultValue: "Video" }) },
  ];
  return (
    <View>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("music.modeLabel", { defaultValue: "Play as" })} style={styles.modeSwitch}>
        {options.map(option => {
          const on = mode === option.value;
          return (
            <TouchableOpacity
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => choose(option.value)}
              style={styles.modeOption}
            >
              {/* Fill on a child view so the theme's control material leaves it alone. */}
              {on && <View pointerEvents="none" style={styles.modeOptionOn} />}
              <Text style={[styles.modeText, !on && styles.modeTextIdle]}>{option.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {card}
    </View>
  );
};

type RadioChartSort = "picks" | "played" | "voted" | "trending";

/**
 * Radio as a chart: our hand-picked stations, or radio-browser's top list
 * ranked by plays, votes or how fast it is climbing. The picked station
 * plays from its card.
 */
export const RadioChart: React.FC<{ curated: RadioStation[]; onRetryPicks?: () => unknown; full?: boolean; onPick?: () => void }> = ({ curated, onRetryPicks, full, onPick }) => {
  const { t } = useTranslation();
  const [sort, setSort] = useState<RadioChartSort>("picks");
  const { data: top = [], isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ["radio-stations-top"],
    queryFn: () => getTopStations(30),
    enabled: sort !== "picks",
    staleTime: 10 * 60_000,
  });
  const [search, setSearch] = useState("");
  const found = useChartSearch("radio", search, searchRadio);
  const chartStations = useMemo(() => {
    if (sort === "picks") return curated;
    const field = sort === "played" ? "clickcount" : sort === "voted" ? "votes" : "clicktrend";
    return [...top].sort((a, b) => (b[field] || 0) - (a[field] || 0)).slice(0, 20);
  }, [sort, curated, top]);
  // Skipping walks the list as shown, search matches from the directory included.
  const stations = useMemo(() => {
    if (!search.trim()) return chartStations;
    const seen = new Set(chartStations.map(s => s.stationuuid));
    return [...chartStations, ...found.items.filter(s => !seen.has(s.stationuuid))];
  }, [chartStations, found.items, search]);
  const stationRow = (station: RadioStation): ChartShelfRow => ({
    id: station.stationuuid,
    title: station.name.trim(),
    // Web: "chillout, lofi · US".
    subtitle: [getPrimaryTags(station.tags).join(", "), station.countrycode].filter(Boolean).join(" · "),
    thumb: stationLogo(station) || undefined,
  });
  return (
    <ChartShelf
      full={full}
      onPick={onPick}
      icon="Radio"
      title={t("music.radioStations")}
      sorts={[
        { value: "picks", label: t("music.radioPicks", { defaultValue: "Our picks" }) },
        { value: "played", label: t("music.mostPlayed", { defaultValue: "Most played" }) },
        { value: "voted", label: t("music.mostVoted", { defaultValue: "Most voted" }) },
        { value: "trending", label: t("music.trending", { defaultValue: "Trending" }) },
      ]}
      sort={sort}
      onSort={setSort}
      rows={chartStations.map(stationRow)}
      search={search}
      onSearchChange={setSearch}
      moreRows={found.items.map(stationRow)}
      searchingMore={found.isSearching}
      loading={sort === "picks" ? curated.length === 0 && !onRetryPicks : isLoading}
      onRetry={sort === "picks" ? onRetryPicks : isLoadingError ? refetch : undefined}
      emptyText={t("music.noStationsAvailable", { defaultValue: "No stations available" })}
      thumbs="square"
      renderSelected={(id, { next }) => {
        const index = stations.findIndex(item => item.stationuuid === id);
        if (index < 0) return null;
        const following = stations.length > 1 ? stations[(index + 1) % stations.length] : undefined;
        return <RadioStage key={id} station={stations[index]} next={following} onNext={following ? next : undefined} />;
      }}
    />
  );
};

const styles = StyleSheet.create({
  modeSwitch: { flexDirection: "row", alignSelf: "flex-start", gap: 2, padding: 2, marginBottom: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)" },
  modeOption: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, overflow: "hidden" },
  modeOptionOn: { ...StyleSheet.absoluteFillObject, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)" },
  modeText: { color: "#fff", fontSize: 12, fontWeight: "600", lineHeight: 16 },
  modeTextIdle: { opacity: 0.65 },
  listContent: {
    paddingBottom: TAB_BAR_PAGE_END,
  },
  rowWrap: {
    paddingHorizontal: FEED_SIDE,
  },
  // Web: `px-2 pb-2` around `flex gap-1.5 pl-1 py-1`.
  subTabRow: {
    gap: 6,
    paddingLeft: FEED_SIDE + 4,
    paddingRight: FEED_SIDE,
    paddingVertical: 4,
    marginBottom: 8,
  },
  // `px-3 py-1.5 rounded-lg text-xs font-medium`, icon 14.
  subTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  subTabText: {
    color: SUB_TAB_IDLE,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  scrollerTabRow: { gap: 0, paddingLeft: 0, paddingRight: 0, paddingVertical: 0, marginBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.14)", minWidth: "100%" },
  scrollerTab: { height: 44, paddingHorizontal: 14, paddingVertical: 0, borderRadius: 0 },
  scrollerTabText: { fontSize: 14.5, lineHeight: 19, fontWeight: "600", color: "#A7A7AE" },
  scrollerTabLine: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, backgroundColor: "#FFFFFF" },
  subTabTextOn: {
    color: "#FFFFFF",
  },
  favorites: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  radioChrome: {
    paddingBottom: 6,
  },
  searchWrap: {
    marginHorizontal: FEED_SIDE,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    color: "#FFFFFF",
    fontSize: 14,
    padding: 0,
  },
  genreRow: {
    gap: 8,
    paddingHorizontal: FEED_SIDE,
    paddingVertical: 10,
  },
  genrePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  genrePillOn: {
    borderColor: "rgba(255,255,255,0.22)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  genreText: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
  },
  genreTextOn: {
    color: "#FFFFFF",
  },
  loader: {
    paddingVertical: 24,
  },
  waiting: {
    maxWidth: undefined,
    paddingTop: 12,
    gap: 24,
  },
});

export default React.memo(MusicFeed);
