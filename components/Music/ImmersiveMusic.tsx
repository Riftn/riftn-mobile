/**
 * ImmersiveMusic: the Music tab on phones in the Immersive theme
 * ==============================================================
 * Port of web's `components/app/music/ImmersiveMusic`: the turntable up front
 * with the song chart under it, then music videos, radio and stages. Tablets
 * and the other themes keep MusicFeed.
 *
 * One Animated list, like MusicFeed, so HomeScreen's scroll handler keeps
 * sliding the capsule away and back. The deck lives in the list's header,
 * which is never recycled, so a playing song survives scrolling and tabs.
 *
 * @module components/Music/ImmersiveMusic
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated, { LinearTransition, useReducedMotion } from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import SkeletonBlock from "../Feed/SkeletonBlock";
import BlurSafeImage from "../common/BlurSafeImage";
import FeedCard from "../Home/FeedCard";
import type { AudioDeckControls } from "../Home/AudioDeck";
import { spaceMusicChart } from "../Home/spaceMusicArtists";
import { PHONE_FEED_HEIGHT } from "../Home/IslandTopBar";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import { RadioFavoritesRow } from "./RadioFavorites";
import StagesChart from "./StagesChart";
import TalksChart from "./TalksChart";
import { useStages } from "../../context/StageContext";
import { isTalk } from "../../libs/music-talks";
import { RadioChart, type MusicFeedHandle } from "./MusicFeed";
import { fetchMusicVideoChart, MUSIC_VIDEO_CHART_SORTS, type MusicVideoChartSort } from "./music-video-chart";
import { isVisibleInMusic } from "./music-curation";
import { useHorizontalScrollGuard } from "../../context/PagerGestureContext";
import { useRouteBusy } from "../../context/RouteBusyContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useUser } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { useChartSearch } from "../../hooks/useChartSearch";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { SEARCH_INPUT_CLEAR } from "../../hooks/useSearchFieldMaterial";
import { secondsToHMMSS } from "../../libs/date.util";
import { getAvatarUrl, getImageUrl } from "../../libs/misc";
import { MUSIC_SEARCH_SIZE } from "../../libs/music-search";
import { formatCompactNumber, resolveViewCount } from "../../libs/numbers.util";
import { getCuratedCarouselStations, getPrimaryTags, type RadioStation } from "../../libs/radio-browser";
import { PUT_AWAY } from "../../libs/put-away";
import { toggleRadioStation, useRadioPlayer } from "../../libs/radio-player";
import { stationLogo } from "../../libs/radio-logo";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { getNFTs, type GetNFTsResult } from "../../services/nft.service";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import LoadErrorState from "../ui/LoadErrorState";

const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

type Tab = "all" | "talks" | "tracks" | "videos" | "radio" | "stages";
const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "music.all" },
  { value: "talks", label: "music.talks" },
  { value: "tracks", label: "music.tracks" },
  { value: "videos", label: "music.videos" },
  { value: "radio", label: "music.radio" },
  { value: "stages", label: "nav.stages" },
];

type SongSort = "trending" | "popular" | "new";
const SONG_SORTS: { value: SongSort; key: string; fallback: string }[] = [
  { value: "trending", key: "music.mostPlayed", fallback: "Most played" },
  { value: "popular", key: "music.mostLiked", fallback: "Most liked" },
  { value: "new", key: "music.mostRecent", fallback: "Most recent" },
];

const CHART_SIZE = 50;
/** Songs under the deck on All before "See all". */
const SHORT_CHART = 8;
const SIDE = 14;
const ART = 44;
const SOFT = "rgba(255,255,255,0.72)";
const QUIET = "rgba(255,255,255,0.08)";

/** What a row or a tile needs from a post. */
interface Entry {
  id: string;
  post: GetNFTsResult;
  artist?: string;
  title: string;
  by: string;
  byId: string;
  avatar?: string;
  cover?: string;
  views: number;
  length?: string;
  rank: number | null;
}

function toEntry(post: GetNFTsResult, index: number): Entry {
  const any = post as any;
  const raw = any.thumbnail || post.thumbnailUrl || post.imageUrl || "";
  const seconds = any.audioDuration || post.videoDuration;
  const length = seconds ? secondsToHMMSS(seconds) : undefined;
  const avatarSource = any.minterUser?.avatarImageUrl || any.minterAvatarUrl || "";
  const avatar = avatarSource ? getAvatarUrl(avatarSource) : undefined;
  return {
    id: String(post.tokenId ?? post.id ?? index),
    post,
    artist: post.minter || post.minterUsername || post.mintername,
    title: post.name?.trim() || any.title || String(any.description || "").split("\n")[0] || "",
    by: any.minterDisplayName || any.minterUsername || any.mintername || "",
    byId: any.minterUsername || post.minter || "",
    avatar: avatar && avatar !== "default-avatar" ? avatar : undefined,
    cover: raw ? getImageUrl(raw, 480) : undefined,
    views: resolveViewCount(post) || 0,
    length: length && length !== "00:00" && length !== "0:00" ? length : undefined,
    rank: index + 1,
  };
}

/** Chart matches keep their place; matches from the rest of Riftn follow. */
function withSearch(chart: Entry[], query: string, found: GetNFTsResult[]): Entry[] {
  if (!query) return chart;
  const matches = chart.filter((entry) => `${entry.title} ${entry.by}`.toLocaleLowerCase().includes(query));
  const shown = new Set(matches.map((entry) => entry.id));
  return [...matches, ...found.map(toEntry).filter((entry) => !shown.has(entry.id)).map((entry) => ({ ...entry, rank: null }))];
}

const Guarded: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const guard = useHorizontalScrollGuard();
  return guard ? <GestureDetector gesture={guard}>{children}</GestureDetector> : children;
};

/** The picked tab's key slides between tabs; its fill is a view of its own (see libs/jsx/controls). */
const Tabs: React.FC<{ value: Tab; onChange: (tab: Tab) => void }> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const still = useReducedMotion();
  const [spots, setSpots] = useState<Partial<Record<Tab, { x: number; width: number }>>>({});
  const spot = spots[value];
  return (
    <Guarded>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        <View className="dark-surface" style={styles.tabRow}>
          {spot && (
            <Animated.View pointerEvents="none" layout={still ? undefined : LinearTransition.duration(240)}
              style={[styles.tabKey, { left: spot.x, width: spot.width, backgroundColor: isLight ? "#111114" : "#ffffff" }]} />
          )}
          {TABS.map((tab) => {
            const on = tab.value === value;
            const ink = isLight ? (on ? "#ffffff" : "rgba(11,11,13,.76)") : on ? "#0b0b0d" : SOFT;
            return (
              <Pressable
                key={tab.value}
                onPress={() => onChange(tab.value)}
                onLayout={(e) => { const { x, width } = e.nativeEvent.layout; if (width > 0) setSpots((last) => ({ ...last, [tab.value]: { x, width } })); }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={styles.tab}
              >
                <Text style={[styles.tabText, { color: ink }]}>{t(tab.label)}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </Guarded>
  );
};

const ShelfTitle: React.FC<{ title: string; onMore?: () => void }> = ({ title, onMore }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.shelfTitle}>
      <Text style={styles.shelfTitleText}>{title}</Text>
      {onMore && (
        <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={`${t("stages.seeAll")}: ${title}`} style={styles.more}>
          <Text style={styles.moreText}>{t("stages.seeAll")}</Text>
          <Icon name="ChevronRight" size={16} color={SOFT} />
        </Pressable>
      )}
    </View>
  );
};

const SearchField: React.FC<{ value: string; onChange: (value: string) => void; label: string; busy: boolean }> = ({ value, onChange, label, busy }) => {
  const { t } = useTranslation();
  const words = `${t("common.search")} · ${label}`;
  return (
    <View style={styles.search}>
      <Icon name="Search" size={16} color={SOFT} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={words}
        placeholderTextColor={SOFT}
        accessibilityLabel={words}
        style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {busy ? <ActivityIndicator size="small" color={SOFT} /> : !!value && (
        <Pressable accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")} onPress={() => onChange("")} hitSlop={14}>
          <Icon name="X" size={16} color={SOFT} />
        </Pressable>
      )}
    </View>
  );
};

function Sorts<S extends string>({ options, value, onChange }: { options: readonly { value: S; key: string; fallback: string }[]; value: S; onChange: (value: S) => void }) {
  const { t } = useTranslation();
  return (
    <Guarded>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sorts}>
        {options.map((option) => {
          const on = option.value === value;
          return (
            <Pressable key={option.value} onPress={() => onChange(option.value)} accessibilityRole="button" accessibilityState={{ selected: on }} style={styles.sort}>
              <Text style={[styles.sortText, on && styles.sortOn]}>{t(option.key, { defaultValue: option.fallback })}</Text>
              {on && <View pointerEvents="none" style={styles.sortLine} />}
            </Pressable>
          );
        })}
      </ScrollView>
    </Guarded>
  );
}

/** A song's cover, or a small record with the artist's picture on its label. */
const DiscArt: React.FC<{ entry: Entry }> = ({ entry }) => {
  const [failed, setFailed] = useState(false);
  if (entry.cover && !failed) {
    return <Image source={{ uri: entry.cover }} style={styles.cover} contentFit="cover" transition={120} onError={() => setFailed(true)} />;
  }
  return (
    <View className="dark-surface" style={styles.disc}>
      <LinearGradient colors={["#3c3c42", "#141416", "#141416", "#34343a"]} locations={[0, 0.36, 0.62, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.groove, { width: 36, height: 36, borderRadius: 18 }]} />
      <View style={[styles.groove, { width: 28, height: 28, borderRadius: 14 }]} />
      <View style={styles.label}>
        {entry.avatar && <Image source={{ uri: entry.avatar }} style={StyleSheet.absoluteFill} contentFit="cover" />}
      </View>
    </View>
  );
};

/** Three small bars beside the song that is playing. */
const PlayingBars = () => (
  <View style={styles.bars}>{[8, 14, 10].map((height, i) => <View key={i} style={[styles.bar, { height }]} />)}</View>
);

const SongRow = React.memo(({ entry, current, playing, plays, onPick }: { entry: Entry; current: boolean; playing: boolean; plays: string; onPick: (entry: Entry) => void }) => {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => onPick(entry)} accessibilityRole="button" accessibilityState={{ selected: current }} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {current && <View pointerEvents="none" style={styles.rowOn} />}
      <View style={styles.rank}>{current && playing ? <PlayingBars /> : <Text style={styles.rankText}>{entry.rank ?? "–"}</Text>}</View>
      <DiscArt entry={entry} />
      <View style={styles.words}>
        <Text numberOfLines={1} style={styles.songTitle}>{entry.title || t("audioPost.untitled")}</Text>
        <Text numberOfLines={1} style={styles.small}>{[entry.by, plays].filter(Boolean).join(" · ")}</Text>
      </View>
      {entry.length && <Text style={[styles.small, styles.digits]}>{entry.length}</Text>}
    </Pressable>
  );
});
SongRow.displayName = "SongRow";

const VideoTile: React.FC<{ entry: Entry; plays: string; wide?: boolean; onOpen: (entry: Entry) => void }> = ({ entry, plays, wide = false, onOpen }) => {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => onOpen(entry)} accessibilityRole="button" style={({ pressed }) => [wide ? styles.videoWide : styles.video, pressed && { opacity: 0.85 }]}>
      <View style={styles.videoCover}>
        {entry.cover ? <Image source={{ uri: entry.cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : <Icon name="Play" size={26} color={SOFT} />}
        {entry.length && <View className="dark-surface" style={styles.length}><Text style={styles.lengthText}>{entry.length}</Text></View>}
      </View>
      <Text numberOfLines={2} style={styles.songTitle}>{entry.title || t("audioPost.untitled")}</Text>
      <Text numberOfLines={1} style={styles.small}>{[entry.by, plays].filter(Boolean).join(" · ")}</Text>
    </Pressable>
  );
};

const StationTile: React.FC<{ station: RadioStation }> = ({ station }) => {
  const { t } = useTranslation();
  const { station: current, isPlaying } = useRadioPlayer();
  const [failed, setFailed] = useState(false);
  const on = current?.stationuuid === station.stationuuid && isPlaying;
  const logo = stationLogo(station);
  return (
    <Pressable onPress={() => toggleRadioStation(station)} accessibilityRole="button" accessibilityLabel={`${t(on ? "audioPost.pause" : "audioPost.play")} ${station.name}`} style={({ pressed }) => [styles.station, pressed && { opacity: 0.85 }]}>
      <View style={styles.stationCover}>
        {logo && !failed
          ? <Image source={{ uri: logo }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(true)} />
          : <Icon name="Radio" size={28} color={SOFT} />}
        <View className="dark-surface" style={styles.stationKey}><Icon name={on ? "Pause" : "Play"} size={15} color="#ffffff" fill="#ffffff" /></View>
      </View>
      <Text numberOfLines={1} style={styles.songTitle}>{station.name}</Text>
      <Text numberOfLines={1} style={styles.small}>{getPrimaryTags(station.tags).join(", ") || t("music.radio")}</Text>
    </Pressable>
  );
};

const RowSkeletons = () => (
  <View>
    {Array.from({ length: 6 }, (_, i) => (
      <View key={i} style={styles.row}>
        <View style={styles.rank} />
        <SkeletonBlock style={[styles.bone, { width: ART, height: ART, borderRadius: 8 }]} />
        <View style={styles.words}>
          <SkeletonBlock style={[styles.bone, { width: "70%", height: 14 }]} />
          <SkeletonBlock style={[styles.bone, { width: "34%", height: 12 }]} />
        </View>
      </View>
    ))}
  </View>
);

/** Takes the deck's size, so nothing under it moves when the song arrives. */
const DeckSkeleton = () => (
  <View style={{ gap: 14 }}>
    <SkeletonBlock style={[styles.bone, { width: "100%", aspectRatio: 1 / 0.87, borderRadius: 16 }]} />
    <SkeletonBlock style={[styles.bone, { width: "72%", height: 28 }]} />
    <SkeletonBlock style={[styles.bone, { width: "40%", height: 28 }]} />
    <SkeletonBlock style={[styles.bone, { width: "100%", height: 66 }]} />
    <SkeletonBlock style={[styles.bone, { width: "100%", height: 44, borderRadius: 10 }]} />
    <SkeletonBlock style={[styles.bone, { width: "100%", height: 44, borderRadius: 10 }]} />
  </View>
);

export interface ImmersiveMusicProps {
  active?: boolean;
  scrollHandler?: any;
  onScrollBegin?: () => void;
  onScrollEnd?: () => void;
  onRefresh?: () => void;
  feedRef?: React.MutableRefObject<MusicFeedHandle | null>;
}

const NO_POSTS: GetNFTsResult[] = [];

const ImmersiveMusic: React.FC<ImmersiveMusicProps> = ({ active = true, scrollHandler, onScrollBegin, onScrollEnd, onRefresh, feedRef }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { isLight } = useAppTheme();
  const { showUserProfile } = useUserProfileSheet();
  const scrollLifecycle = useFeedScrollLifecycle(onScrollBegin, onScrollEnd, active);
  const user = useUser();
  const address = user?.walletAddress || user?.address || undefined;
  const publicPost = useHomePostFilter();
  const listRef = useRef<FlatList<any> | null>(null);

  const [tab, setTab] = useState<Tab>("all");
  const [songSort, setSongSort] = useState<SongSort>("trending");
  const [videoSort, setVideoSort] = useState<MusicVideoChartSort>("views");
  const [songSearch, setSongSearch] = useState("");
  const [videoSearch, setVideoSearch] = useState("");
  const songQuery = songSearch.trim().toLocaleLowerCase();
  const videoQuery = videoSearch.trim().toLocaleLowerCase();

  // ── Data ──────────────────────────────────────────────────────────────────

  const { data: songPosts = NO_POSTS, isLoading: songsLoading, isLoadingError: songsFailed, refetch: refetchSongs } = useQuery({
    queryKey: ["music-deck-songs", address, songSort],
    queryFn: async () => ((await getNFTs({ postType: "feed-audio", unit: CHART_SIZE, sortMode: songSort, address })).result || []).filter((post) => isVisibleInMusic(post) && !isTalk(post)),
    staleTime: 5 * 60_000,
  });
  // On its own page the opening shape stays until the first chart is here.
  useRouteBusy(songsLoading);
  const { data: videoPosts = NO_POSTS, isLoading: videosLoading, isLoadingError: videosFailed, refetch: refetchVideos } = useQuery({
    queryKey: ["music-video-chart", address, videoSort],
    queryFn: async () => (await fetchMusicVideoChart(videoSort, address)).filter(isVisibleInMusic),
    staleTime: 5 * 60_000,
  });
  const { data: stations = [], isLoadingError: stationsFailed, refetch: refetchStations } = useQuery({
    queryKey: ["radio-stations-curated"],
    queryFn: () => getCuratedCarouselStations(),
    staleTime: 10 * 60_000,
  });
  const songsFound = useChartSearch("audio", songSearch, async (query) =>
    ((await getNFTs({ postType: "feed-audio", search: query, unit: MUSIC_SEARCH_SIZE, sortMode: "trending", address })).result || []).filter((post) => isVisibleInMusic(post) && !isTalk(post)));
  const videosFound = useChartSearch("music-videos", videoSearch, async (query) =>
    ((await getNFTs({ category: "Music", postType: "video", search: query, unit: MUSIC_SEARCH_SIZE, sortMode: "trending", address })).result || []).filter(isVisibleInMusic));

  const songChart = useMemo(() => spaceMusicChart(songPosts.filter(publicPost).map(toEntry), songSort), [songPosts, publicPost, songSort]);
  const songs = useMemo(() => withSearch(songChart, songQuery, songsFound.items), [songChart, songQuery, songsFound.items]);
  const videoChart = useMemo(() => videoPosts.filter(publicPost).map(toEntry), [videoPosts, publicPost]);
  const videos = useMemo(() => withSearch(videoChart, videoQuery, videosFound.items), [videoChart, videoQuery, videosFound.items]);
  const plays = useCallback((entry: Entry) => (entry.views > 0 ? t("music.viewsCount", { count: entry.views, views: formatCompactNumber(entry.views) }) : ""), [t]);

  // ── The deck ──────────────────────────────────────────────────────────────

  const [picked, setPicked] = useState<Entry | null>(null);
  const [press, setPress] = useState({ id: "", times: 0 });
  const [playing, setPlaying] = useState(false);
  const song = picked ?? songChart[0];
  const songId = song?.id;
  const choose = useCallback((entry: Entry) => {
    setPicked(entry);
    setPress((last) => ({ id: entry.id, times: last.times + 1 }));
  }, []);
  const songsRef = useRef({ songs, songId });
  songsRef.current = { songs, songId };
  const step = useCallback((by: 1 | -1) => {
    const { songs: rows, songId: at } = songsRef.current;
    if (!rows.length) return;
    const index = rows.findIndex((entry) => entry.id === at);
    choose(rows[index < 0 ? 0 : (index + by + rows.length) % rows.length]);
  }, [choose]);

  const onSongs = tab === "all" || tab === "tracks";
  const canStep = songs.length > 1;
  const place = song ? songChart.find((entry) => entry.id === song.id)?.rank : null;
  const sortLabel = t(SONG_SORTS.find((option) => option.value === songSort)!.key);
  const deck = useMemo<AudioDeckControls | undefined>(() => song && {
    kicker: place ? `#${place} · ${sortLabel}` : undefined,
    meta: (
      <View style={styles.meta}>
        <Pressable onPress={() => song.byId && showUserProfile(song.byId)} accessibilityRole="button" hitSlop={8} style={styles.artist}>
          {song.avatar && <Image source={{ uri: song.avatar }} style={styles.avatar} contentFit="cover" />}
          <Text numberOfLines={1} style={[styles.artistName, { color: isLight ? "#111114" : "#ffffff" }]}>{song.by}</Text>
        </Pressable>
        <Text style={[styles.small, { color: isLight ? "rgba(11,11,13,.76)" : SOFT }]}>{plays(song)}</Text>
      </View>
    ),
    onPrevious: canStep ? () => step(-1) : undefined,
    onNext: canStep ? () => step(1) : undefined,
    presses: press.id === song.id ? press.times : 0,
    onPlayingChange: setPlaying,
  }, [song, place, sortLabel, plays, canStep, step, press, showUserProfile, isLight]);

  // The deck is on screen until most of it has scrolled off the top.
  const [deckInView, setDeckInView] = useState(true);
  const deckBottom = useRef(0);
  const readDeck = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (deckBottom.current > 0) setDeckInView(e.nativeEvent.contentOffset.y < deckBottom.current - PHONE_FEED_HEIGHT - 120);
  }, []);
  const deckVisible = active && onSongs && deckInView;

  const toTop = useCallback((animated: boolean) => {
    listRef.current?.scrollToOffset({ offset: 0, animated });
    setDeckInView(true);
  }, []);
  const openAtTop = useCallback(() => toTop(true), [toTop]);
  useEffect(() => {
    if (!feedRef) return;
    feedRef.current = { scrollToTop: () => toTop(true) };
    return () => { feedRef.current = null; };
  }, [feedRef, toTop]);
  const openTab = useCallback((next: Tab) => { setTab(next); toTop(false); }, [toTop]);

  // Finished stages are listed under Talks; All shows the ones on now or coming up.
  const { liveSpaces, scheduledSpaces } = useStages();
  const stagesOn = liveSpaces.length + scheduledSpaces.length > 0;
  const renderTalk = useCallback((post: GetNFTsResult, folded: boolean) => (
    <FeedCard item={post as unknown as UnifiedFeedItem} desk isVisible={active && !folded} />
  ), [active]);

  const openPost = useCallback((entry: Entry) => navigation.navigate(ScreenNames.FeedDetail, { tokenId: entry.id, postId: entry.id }), [navigation]);

  // ── The page ──────────────────────────────────────────────────────────────

  const glow = song ? song.cover || song.avatar : undefined;
  const page = isLight ? ["#ffffff", "rgba(255,255,255,0)", "#ffffff"] as const : ["#000000", "rgba(0,0,0,0)", "#000000"] as const;
  const header = (
    <View>
      <View style={styles.top} />
      <Tabs value={tab} onChange={openTab} />
      <View collapsable={false} style={!onSongs && PUT_AWAY}>
        <View className="dark-surface" style={styles.stage} onLayout={(e) => { const { y, height } = e.nativeEvent.layout; if (height > 0) deckBottom.current = y + height; }}>
          {glow && (
            <View pointerEvents="none" style={styles.glow}>
              <BlurSafeImage key={songId} source={{ uri: glow }} style={[StyleSheet.absoluteFill, { opacity: isLight ? 0.26 : 0.42, transform: [{ scale: 1.3 }] }]} contentFit="cover" blurRadius={60} />
              <LinearGradient colors={page} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
            </View>
          )}
          {song && deck
            ? <FeedCard key={song.id} item={song.post as unknown as UnifiedFeedItem} isVisible={deckVisible} audioDeck={deck} />
            : songsLoading ? <DeckSkeleton /> : songsFailed ? <LoadErrorState compact onRetry={refetchSongs} /> : <Text style={styles.none}>{t("music.noAudioUploads")}</Text>}
        </View>
        <View style={styles.section}>
          <ShelfTitle title={t("music.tracks")} onMore={tab === "all" ? () => openTab("tracks") : undefined} />
          <SearchField value={songSearch} onChange={setSongSearch} label={t("music.tracks")} busy={songsFound.isSearching} />
          <Sorts options={SONG_SORTS} value={songSort} onChange={setSongSort} />
        </View>
      </View>
      {tab === "videos" && (
        <View style={styles.section}>
          <SearchField value={videoSearch} onChange={setVideoSearch} label={t("music.musicVideos")} busy={videosFound.isSearching} />
          <Sorts options={MUSIC_VIDEO_CHART_SORTS} value={videoSort} onChange={setVideoSort} />
        </View>
      )}
      {tab === "radio" && (
        <View style={styles.chartTab}>
          <RadioFavoritesRow style={{ paddingBottom: 12 }} inset={SIDE} />
          <View style={styles.chart}><RadioChart full onPick={openAtTop} curated={stations} onRetryPicks={stationsFailed ? refetchStations : undefined} /></View>
        </View>
      )}
      {tab === "talks" && <View style={[styles.chartTab, styles.chart]}><TalksChart full onPick={openAtTop} renderPost={renderTalk} /></View>}
      {tab === "stages" && <View style={[styles.chartTab, styles.chart]}><StagesChart full onPick={openAtTop} /></View>}
    </View>
  );

  const footer = tab === "all" ? (
    <View>
      {videoChart.length > 0 && (
        <View style={styles.shelf}>
          <View style={styles.inset}><ShelfTitle title={t("music.musicVideos")} onMore={() => openTab("videos")} /></View>
          <Guarded>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
              {videoChart.slice(0, 12).map((entry) => <VideoTile key={entry.id} entry={entry} plays={plays(entry)} onOpen={openPost} />)}
            </ScrollView>
          </Guarded>
        </View>
      )}
      {stations.length > 0 && (
        <View style={styles.shelf}>
          <View style={styles.inset}><ShelfTitle title={t("music.radioStations")} onMore={() => openTab("radio")} /></View>
          <Guarded>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
              {stations.slice(0, 14).map((station) => <StationTile key={station.stationuuid} station={station} />)}
            </ScrollView>
          </Guarded>
        </View>
      )}
      {stagesOn && <View style={[styles.shelf, styles.chart]}><StagesChart /></View>}
    </View>
  ) : null;

  const rows = tab === "all" ? (songQuery ? songs : songs.slice(0, SHORT_CHART)) : tab === "tracks" ? songs : tab === "videos" ? videos : [];
  const loading = onSongs ? songsLoading : tab === "videos" && videosLoading;
  const searching = onSongs ? songsFound.isSearching : videosFound.isSearching;
  const renderItem = useCallback(({ item }: ListRenderItemInfo<Entry>) => (onSongs
    ? <SongRow entry={item} current={item.id === songId} playing={playing} plays={plays(item)} onPick={choose} />
    : <VideoTile entry={item} plays={plays(item)} wide onOpen={openPost} />
  ), [onSongs, songId, playing, plays, choose, openPost]);
  const retry = onSongs ? (songsFailed ? refetchSongs : undefined) : videosFailed ? refetchVideos : undefined;
  // On the songs tabs the deck above already says it, with the same Retry.
  const empty = tab === "talks" || tab === "radio" || tab === "stages" ? null : loading ? <RowSkeletons /> : retry && !searching ? (onSongs ? null : <LoadErrorState compact onRetry={retry} />) : (
    <Text style={styles.none}>{searching ? t("explorePage.searching") : t("explorePage.noResults")}</Text>
  );

  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    onRefresh?.();
    try {
      await queryClient.invalidateQueries({ predicate: (q) => /^(music|radio)-/.test(String(q.queryKey?.[0] ?? "")) });
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh, queryClient]);

  return (
    <View style={styles.root}>
      <AnimatedFlatList
        ref={listRef as any}
        data={rows}
        keyExtractor={(entry: Entry) => `${onSongs ? "s" : "v"}-${entry.id}`}
        renderItem={renderItem as any}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={scrollHandler}
        onScrollBeginDrag={scrollLifecycle.begin}
        onScrollEndDrag={(e) => { readDeck(e); scrollLifecycle.endDrag(); }}
        onMomentumScrollBegin={scrollLifecycle.momentumBegin}
        onMomentumScrollEnd={(e) => { readDeck(e); scrollLifecycle.momentumEnd(); }}
        scrollEventThrottle={scrollHandler ? 16 : 24}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FFFFFF" progressViewOffset={PHONE_FEED_HEIGHT} />}
      />
      <DeHubRefreshMark pill={active} refreshing={refreshing} topInset={PHONE_FEED_HEIGHT} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { paddingBottom: TAB_BAR_PAGE_END + 64 },
  top: { height: PHONE_FEED_HEIGHT },
  inset: { paddingHorizontal: SIDE },
  section: { paddingHorizontal: SIDE, paddingTop: 20 },
  chartTab: { paddingTop: 16 },
  /** The shared charts bring 8 of their own; this lines them up with the rest. */
  chart: { paddingHorizontal: SIDE - 8 },
  shelf: { paddingTop: 28 },
  shelfRow: { gap: 14, paddingHorizontal: SIDE },
  none: { paddingVertical: 32, paddingHorizontal: SIDE, textAlign: "center", color: SOFT, fontSize: 14 },
  bone: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 6 },

  tabs: { paddingHorizontal: SIDE, paddingVertical: 8 },
  tabRow: { flexDirection: "row", gap: 4 },
  tabKey: { position: "absolute", top: 3, bottom: 3, borderRadius: 10 },
  tab: { height: 44, paddingHorizontal: 14, justifyContent: "center" },
  tabText: { fontSize: 14, fontWeight: "600" },

  stage: { paddingHorizontal: SIDE, paddingTop: 8 },
  glow: { position: "absolute", left: 0, right: 0, top: 0, height: 640, overflow: "hidden" },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  artist: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1, minHeight: 28 },
  avatar: { width: 26, height: 26, borderRadius: 13 },
  artistName: { fontSize: 14, fontWeight: "600", flexShrink: 1 },

  shelfTitle: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  shelfTitleText: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  more: { height: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 12 },
  moreText: { color: SOFT, fontSize: 14, fontWeight: "600" },
  search: { height: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: QUIET },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 15, padding: 0 },
  sorts: { gap: 18 },
  sort: { height: 44, justifyContent: "center" },
  sortText: { color: SOFT, fontSize: 14, fontWeight: "600" },
  sortOn: { color: "#FFFFFF" },
  sortLine: { position: "absolute", left: 0, right: 0, bottom: 5, height: 2, borderRadius: 2, backgroundColor: "#FFFFFF" },

  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: SIDE - 8, paddingVertical: 7, paddingLeft: 4, paddingRight: 10 },
  rowOn: { ...StyleSheet.absoluteFillObject, borderRadius: 12, backgroundColor: QUIET },
  rank: { width: 26, alignItems: "center" },
  rankText: { color: SOFT, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 14 },
  bar: { width: 3, borderRadius: 1, backgroundColor: "#FFFFFF" },
  cover: { width: ART, height: ART, borderRadius: 8, backgroundColor: QUIET },
  disc: { width: ART, height: ART, borderRadius: ART / 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#141416" },
  groove: { position: "absolute", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)" },
  label: { width: 18, height: 18, borderRadius: 9, overflow: "hidden", backgroundColor: "#ecebe6" },
  words: { flex: 1, minWidth: 0, gap: 3 },
  songTitle: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  small: { color: SOFT, fontSize: 13, lineHeight: 18 },
  digits: { fontVariant: ["tabular-nums"] },

  video: { width: 248, gap: 4 },
  videoWide: { marginHorizontal: SIDE, marginBottom: 22, gap: 4 },
  videoCover: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: QUIET, marginBottom: 6 },
  length: { position: "absolute", right: 8, bottom: 8, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.74)" },
  lengthText: { color: "#ffffff", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  station: { width: 132, gap: 4 },
  stationCover: { width: 132, height: 132, borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: QUIET, marginBottom: 6 },
  stationKey: { position: "absolute", right: 8, bottom: 8, width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.74)" },
});

export default React.memo(ImmersiveMusic);
