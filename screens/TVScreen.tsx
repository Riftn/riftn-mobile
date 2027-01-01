import { MenuViewport } from "../components/Chat/MenuViewport";
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { usePersistentVideoPlayer } from '../hooks/usePersistentVideoPlayer';
import { PersistentVideoView } from '../components/common/PersistentVideoView';
import { useAlwaysOnChannel } from '../hooks/useAlwaysOnChannel';
import { canStartVideo } from '../libs/pictureInPicture';
/**
 * TVScreen
 * ========
 * Live TV: one channel plays at the top and a sideways swipe changes channel.
 * A strip of channel logos sits under the picture, live chat under that.
 * A row above the picture holds back, channel search and the filter chip
 * (All, Your channels, then themes such as Movies, Sports and News, then
 * countries).
 *
 * Streams are HLS (.m3u8) — the service filters out DRM and embed-only hosts
 * exactly as web does, so everything reaching this screen is playable by
 * expo-video natively. Playback failures auto-report through the same
 * `report-broken-channel` edge function web uses.
 *
 * The channel player supports native picture-in-picture and background audio.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  TextInput,
  Platform,
  Animated,
  Easing,
  PanResponder,
  useWindowDimensions,
} from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useRouteBusy } from "../context/RouteBusyContext";

import LiveBufferRing from "../components/LiveViewer/LiveBufferRing";
import { DeHubLoader } from "../components/DeHubLoader";
import { Image } from "expo-image";
import { VideoView, type VideoPlayer } from "expo-video";
import PictureInPictureButton from "../components/common/PictureInPictureButton";
import { MediaControlIcon } from "../components/common/MediaControlGlyph";
import { FULLSCREEN_BUFFER_OPTIONS } from "../libs/videoBuffering";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import Icon from "../components/ui/Icon";
import { openExternalLink } from "../libs/links.utils";
import { TV_APP_URL } from "../libs/tvApp";
import { KitButton, PageEmpty, PageTabs, ScenePane, useTileGlass } from "../components/page/PageKit";
import ThemePanel from "../components/ui/ThemePanel";
import LoadErrorState from "../components/ui/LoadErrorState";
import { formatCount } from "../libs/format-count";
import useKeyboard from "../hooks/useKeyboard";
import { useKeyboardLiftValue } from "../hooks/useKeyboardLiftValue";
import Reanimated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import TVChatPanel from "../components/TV/TVChatPanel";
import { theme } from "../theme";
import { MOTION } from "../theme/motion";
import { track } from "../libs/analytics";
import { shareWithRef } from "../libs/shareRef";
import { KeepDarkScope } from "../libs/jsx/tone";
import { useTranslation } from "react-i18next";
import {
  getTVChannelsByCountry,
  searchTVChannels,
  getAvailableCountries,
  sortTVFilterOptions,
  reportBrokenChannel,
  TV_FILTER_STARRED,
  themeOfFilter,
  type TVChannel,
  type TVFilterSort,
  type TVTheme,
} from "../services/liveTv.service";
import { storage } from "../libs/storage";
import { tvSound } from "../libs/tv-sound";
import { toggleChannelStar, useStarredChannelIds } from "../libs/tvStarred";
import { SceneGlass } from "../components/page/tileGlass";

const PAGE_LIMIT = 1000;
const H_PADDING = 12;
const STRIP_ITEM = 56;
const ROW_HEIGHT = 52;
const TV_SORT_KEY = "tv-filter-sort";

const THEME_KEYS: Record<TVTheme, string> = {
  business: "tv.themeBusiness",
  entertainment: "tv.themeEntertainment",
  education: "tv.themeEducation",
  kids: "tv.themeKids",
  movies: "tv.filterMovies",
  music: "tv.themeMusic",
  news: "tv.themeNews",
  religious: "tv.themeReligious",
  sports: "tv.filterSports",
  other: "tv.themeOther",
};
const SLIDE_EASING = Easing.bezier(0.45, 0, 0.1, 1);

// ── Small parts ─────────────────────────────────────────────────────────────

const ChannelLogo: React.FC<{ channel: TVChannel; size: number; dim?: boolean }> = ({ channel, size, dim }) => (
  <View style={[styles.logo, { width: size, height: size, opacity: dim ? 0.45 : 1 }]}>
    {channel.logo ? (
      <Image source={{ uri: channel.logo }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} />
    ) : (
      <Icon name="Tv" size={Math.round(size * 0.45)} color={theme.colors.neutrals[500]} />
    )}
  </View>
);

/** What a channel shows before its picture arrives, and while it slides in. */
const ChannelPoster: React.FC<{ channel: TVChannel | null; width: number; height: number }> = ({ channel, width, height }) => (
  <View style={[styles.poster, { width, height }]}>
    {!!channel && (
      <KeepDarkScope>
        <ChannelLogo channel={channel} size={64} />
        <Text style={styles.posterName} numberOfLines={1}>{channel.name}</Text>
      </KeepDarkScope>
    )}
  </View>
);

const StarButton: React.FC<{ channelId: string; name: string; size: number }> = ({ channelId, name, size }) => {
  const { t } = useTranslation();
  const starred = useStarredChannelIds().ids.includes(channelId);
  const label = t(starred ? "tv.unstarChannel" : "tv.starChannel", { name });
  return (
    <Pressable
      onPress={() => toggleChannelStar(channelId)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityState={{ selected: starred }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
    >
      <Icon
        name="Star"
        size={size}
        color={starred ? "#FFFFFF" : theme.colors.neutrals[400]}
        fill={starred ? "#FFFFFF" : "none"}
      />
    </Pressable>
  );
};

/** A channel that was playing is opened again this many times before it counts as off the air. */
const REOPEN_WAIT_MS = [500, 3000, 8000];
const DROPS_FORGOTTEN_MS = 60_000;

// ── Picture ─────────────────────────────────────────────────────────────────

const ChannelPicture: React.FC<{
  channel: TVChannel;
  width: number;
  height: number;
  onNext?: () => void;
}> = ({ channel, width, height, onNext }) => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(tvSound.off);
  const [fullscreen, setFullscreen] = useState(false);
  const videoRef = useRef<VideoView>(null);
  const startedAt = useRef(Date.now());
  const hasPlayed = useRef(false);
  const drops = useRef({ count: 0, at: 0 });
  const reopenTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const player: VideoPlayer = usePersistentVideoPlayer(channel.streamUrl, (p) => {
    p.staysActiveInBackground = true;
    p.loop = false;
    p.muted = tvSound.off;
    p.bufferOptions = FULLSCREEN_BUFFER_OPTIONS;
    if (canStartVideo(p)) p.play();
  });

  useEffect(() => {
    startedAt.current = Date.now();
    setIsPlaying(player.playing);
    const sub = player.addListener("playingChange", ({ isPlaying: now }) => {
      setIsPlaying(now);
      if (now) {
        hasPlayed.current = true;
        setReady((was) => {
          if (!was) track("tv_channel_play", { channel_id: channel.id, ms: Date.now() - startedAt.current });
          return true;
        });
      }
    });
    return () => sub.remove();
  }, [player, channel.id]);

  // TV is always on: back from another app or screen, it plays live by itself.
  const reopen = useCallback(() => {
    setFailed(false);
    void player.replaceAsync(channel.streamUrl).then(() => player.play()).catch(() => setFailed(true));
  }, [player, channel.streamUrl]);
  const inView = useAlwaysOnChannel(player, useIsFocused(), reopen, fullscreen);

  // The sound session and lock-screen controls follow the sound
  // (libs/backgroundVideoAudio), so a muted channel never stops other apps' music.

  // A dead stream is the normal failure here — surface it and tell the backend,
  // which is how web keeps the verified channel list clean.
  useEffect(() => {
    const sub = player.addListener("statusChange", ({ status, error }) => {
      if (status === "error" || error) {
        // It was playing: a short drop or a stream that has to be opened again.
        const now = Date.now();
        if (now - drops.current.at > DROPS_FORGOTTEN_MS) drops.current = { count: 0, at: now };
        if (hasPlayed.current && drops.current.count < REOPEN_WAIT_MS.length) {
          clearTimeout(reopenTimer.current);
          reopenTimer.current = setTimeout(reopen, REOPEN_WAIT_MS[drops.current.count]);
          drops.current = { count: drops.current.count + 1, at: now };
          return;
        }
        setFailed(true);
        // Lost while the viewer was away: it is opened again when they return.
        if (!inView()) return;
        track("tv_channel_error", { channel_id: channel.id });
        void reportBrokenChannel(channel.id);
      }
    });
    return () => { sub.remove(); clearTimeout(reopenTimer.current); };
  }, [channel.id, player, inView, reopen]);

  const toggleMute = useCallback(() => {
    tvSound.off = !tvSound.off;
    player.muted = tvSound.off;
    setMuted(tvSound.off);
  }, [player]);

  const retry = useCallback(() => {
    setReady(false);
    drops.current = { count: 0, at: 0 };
    startedAt.current = Date.now();
    reopen();
  }, [reopen]);

  // Native fullscreen brings its own controls, so they are on only there.
  const enterFullscreen = useCallback(() => {
    setFullscreen(true);
    requestAnimationFrame(() => {
      videoRef.current?.enterFullscreen().catch(() => setFullscreen(false));
    });
  }, []);

  return (
    <View style={{ width, height, backgroundColor: "#000000" }}>
      {failed ? (
        <View style={styles.videoFallback}>
          <KeepDarkScope>
            <Text style={styles.playerError}>{t("tv.notBroadcasting")}</Text>
            <Text style={styles.dim}>{t("tv.reportedAutomatically")}</Text>
          </KeepDarkScope>
          <View style={styles.fallbackActions}>
            <KitButton variant="quiet" label={t("common.retry")} onPress={retry} />
            {!!onNext && <KitButton label={t("common.next")} onPress={onNext} />}
          </View>
        </View>
      ) : (
        <>
          <PersistentVideoView
            ref={videoRef}
            allowsPictureInPicture
            startsPictureInPictureAutomatically={isPlaying}
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            fullscreenOptions={{ enable: true }}
            nativeControls={fullscreen}
            onFullscreenExit={() => setFullscreen(false)}
          />
          {!ready && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <ChannelPoster channel={channel} width={width} height={height} />
            </View>
          )}
          <View style={styles.pictureControls}>
            <Pressable
              onPress={toggleMute}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t(muted ? "common.unmute" : "common.mute")}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
            >
              <MediaControlIcon name={muted ? "VolumeX" : "Volume2"} size={18} plain />
            </Pressable>
            <PictureInPictureButton videoRef={videoRef} plain size={36} />
            <Pressable
              onPress={enterFullscreen}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t("player.enterFullscreen")}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
            >
              <MediaControlIcon name="Maximize" size={18} plain />
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
};

// ── Top row: search and the filter chip ────────────────────────────────────
// Same parts as the Friends screen row: a search field, and a chip beside it
// that drops a picker under the row. Typing lists matching channels there.

const BAR_HEIGHT = 52;
/** What the chat keeps over the keyboard: its title, a line or two and the typing box. */
const TYPING_ROOM = 184;
/** The keyboard's height at which the channel row is fully folded away. */
const FOLDED_AT = 160;

type TopPanel = null | "search" | "filters";

const TVTopBar: React.FC<{
  filter: string;
  currentId: string | null;
  /** Where the dropdown starts, from the top of the page. */
  top: number;
  onBack: () => void;
  onFilter: (filter: string) => void;
  onSearchPick: (channel: TVChannel) => void;
}> = ({ filter, currentId, top, onBack, onFilter, onSearchPick }) => {
  const { t } = useTranslation();
  const { pane: chipPane, frost: chipFrost } = useTileGlass();
  const starred = useStarredChannelIds();
  const [search, setSearch] = useSurfaceDraft("screens/TVScreen.tsx:search", "");
  const searchMaterial = useSearchFieldMaterial();
  const [debounced, setDebounced] = useState("");
  const [panel, setPanel] = useState<TopPanel>(null);
  const inputRef = useRef<TextInput>(null);

  // Searching hits the whole channel set, so debounce it.
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(id);
  }, [search]);

  const countries = useQuery({
    queryKey: ["tv-countries"],
    queryFn: getAvailableCountries,
    enabled: panel === "filters",
    staleTime: 5 * 60_000,
  });

  const searching = !!debounced.trim();
  const results = useQuery({
    queryKey: ["tv-search", debounced],
    queryFn: () => searchTVChannels(debounced, 200),
    staleTime: 5 * 60_000,
    enabled: searching && panel === "search",
    placeholderData: (prev) => prev,
  });

  const [sort, setSort] = useState<TVFilterSort>(() => (storage.getString(TV_SORT_KEY) === "count" ? "count" : "az"));
  const pickSort = (next: TVFilterSort) => {
    setSort(next);
    storage.set(TV_SORT_KEY, next);
  };

  // All, then Your channels (once anything is starred), then themes (Movies,
  // Sports, News...), then countries. Country names come from the data; All
  // and the themes are translated first so A to Z follows what the viewer reads.
  const options = useMemo(() => {
    const translated = (countries.data ?? []).map((c) => {
      const theme = themeOfFilter(c.id);
      return {
        ...c,
        label: c.id === "all" ? t("tv.filterAll") : theme ? t(THEME_KEYS[theme]) : c.label,
      };
    });
    const base = sortTVFilterOptions(translated, sort);
    if (!starred.ids.length || !base.length) return base;
    const [all, ...rest] = base;
    return [all, { id: TV_FILTER_STARRED, label: t("tv.filterYourChannels"), count: starred.ids.length }, ...rest];
  }, [countries.data, sort, starred.ids.length, t]);

  const chipTheme = themeOfFilter(filter);
  const chipLabel = filter === "all"
    ? t("tv.filterCountry")
    : filter === TV_FILTER_STARRED ? t("tv.filterYourChannels")
      : chipTheme ? t(THEME_KEYS[chipTheme])
        : options.find((o) => o.id === filter)?.label ?? filter;
  const chipOpen = panel === "filters";

  const close = () => {
    setPanel(null);
    inputRef.current?.blur();
  };

  return (
    <>
      <View style={styles.bar}>
        <Pressable
          onPress={onBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("common.goBack")}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
        >
          <Icon name="ArrowLeft" size={20} color="#FFFFFF" />
        </Pressable>
        <View style={[styles.searchWrap, searchMaterial.surface]}>
          <SceneGlass radius={10} />
          <Icon name="Search" size={15} color={theme.colors.neutrals[400]} />
          <TextInput
            ref={inputRef}
            value={search}
            onChangeText={(text) => { setSearch(text); setPanel("search"); }}
            placeholder={t("tv.searchPlaceholder")}
            placeholderTextColor={theme.colors.neutrals[500]}
            style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
            onFocus={() => { searchMaterial.onFocus(); setPanel("search"); }}
            onBlur={searchMaterial.onBlur}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel={t("tv.searchPlaceholder")}
          />
          {search.length > 0 && (
            <Pressable
              onPress={() => { setSearch.complete(search, ""); setPanel(null); }}
              hitSlop={14}
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.clearSearch")}
            >
              <Icon name="X" size={15} color={theme.colors.neutrals[400]} />
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={() => { inputRef.current?.blur(); setPanel(chipOpen ? null : "filters"); }}
          accessibilityRole="button"
          accessibilityState={{ expanded: chipOpen }}
          accessibilityLabel={`${t("tv.filterCountry")}: ${chipLabel}`}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
        >
          <View style={[styles.chipFill, chipPane, chipOpen && styles.chipFillOpen]}>
            {chipOpen ? null : chipFrost}
            {filter === TV_FILTER_STARRED && (
              <Icon name="Star" size={13} color={chipOpen ? "#111114" : "#FFFFFF"} fill={chipOpen ? "#111114" : "#FFFFFF"} />
            )}
            <Text numberOfLines={1} style={[styles.chipText, chipOpen && styles.chipTextOpen, filter !== "all" && { fontWeight: "700" }]}>
              {chipLabel}
            </Text>
            <Icon name="ChevronDown" size={15} color={chipOpen ? "#111114" : "#FFFFFF"} />
          </View>
        </Pressable>
      </View>

      {(panel === "filters" || (panel === "search" && searching)) && (
        <>
          <Pressable style={[styles.backdrop, { top }]} onPress={close} accessibilityLabel={t("common.close")} />
          <View style={[styles.dropdownRoom, { top }]} pointerEvents="box-none">
          <ThemePanel solid style={styles.dropdown}>
            {panel === "filters" && !options.length ? (
              <PageContentSkeleton section shape="controls" count={5} style={{ paddingVertical: 16 }} />
            ) : panel === "filters" ? (
              <FlatList
                data={options}
                keyExtractor={(c) => c.id}
                keyboardShouldPersistTaps="handled"
                accessibilityRole="radiogroup"
                ListHeaderComponent={
                  <PageTabs<TVFilterSort>
                    size="sm"
                    value={sort}
                    onChange={pickSort}
                    tabs={[
                      { id: "az", label: t("tv.sortAZ") },
                      { id: "count", label: t("tv.sortMostChannels") },
                    ]}
                  />
                }
                renderItem={({ item, index }) => {
                  const on = item.id === filter;
                  const kind = "kind" in item ? item.kind : undefined;
                  const prev = index > 0 ? options[index - 1] : undefined;
                  const prevKind = prev && "kind" in prev ? prev.kind : undefined;
                  const heading = kind && kind !== prevKind
                    ? t(kind === "theme" ? "tv.filterThemes" : "tv.filterCountries")
                    : null;
                  return (
                    <>
                    {heading && (
                      <Text style={[styles.filterHeading, index > 0 && styles.filterRowRule]}>{heading}</Text>
                    )}
                    <Pressable
                      onPress={() => { onFilter(item.id); setPanel(null); }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={({ pressed }) => [styles.filterRow, pressed && styles.pressed]}
                    >
                      {item.id === TV_FILTER_STARRED && <Icon name="Star" size={14} color="#FFFFFF" fill="#FFFFFF" />}
                      <Text numberOfLines={1} style={[styles.filterLabel, on && { fontWeight: "700" }]}>{item.label}</Text>
                      <Text style={styles.filterCount}>{formatCount(item.count)}</Text>
                      <View style={styles.checkSlot}>{on && <Icon name="Check" size={16} color="#FFFFFF" />}</View>
                    </Pressable>
                    </>
                  );
                }}
                ListFooterComponent={
                  <Pressable
                    onPress={() => { void openExternalLink(TV_APP_URL); }}
                    accessibilityRole="link"
                    style={({ pressed }) => [styles.footerLink, pressed && styles.pressed]}
                  >
                    <Text style={styles.footerLinkText}>{t("settings.tvApp")}</Text>
                  </Pressable>
                }
              />
            ) : results.isPending ? (
              <PageContentSkeleton section count={8} style={{ paddingVertical: 12 }} />
            ) : results.isError && !results.data ? (
              <LoadErrorState compact onRetry={results.refetch} />
            ) : (
              <FlatList
                data={results.data ?? []}
                initialNumToRender={14}
                maxToRenderPerBatch={8}
                windowSize={5}
                keyExtractor={(c) => c.id}
                keyboardShouldPersistTaps="handled"
                getItemLayout={(_, i) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * i, index: i })}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => { onSearchPick(item); setSearch.complete(search, ""); close(); }}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <ChannelLogo channel={item} size={36} />
                    <View style={styles.rowText}>
                      <Text style={styles.channelName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.channelCountry} numberOfLines={1}>{item.country}</Text>
                    </View>
                    {item.id === currentId && <View style={styles.liveDot} />}
                    <StarButton channelId={item.id} name={item.name} size={18} />
                  </Pressable>
                )}
                ListEmptyComponent={<PageEmpty icon="tv" title={t("tv.noSearchResults")} />}
              />
            )}
          </ThemePanel>
          </View>
        </>
      )}
    </>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

export default function TVScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { width, height: screenHeight } = useWindowDimensions();
  // Edge-to-edge Android ignores adjustResize, so the window does not shrink
  // when the keyboard opens — lift manually on both platforms, same as
  // LiveChatScreen/CommentSection.
  const { height: kbHeight, isVisible: kbVisible } = useKeyboard();

  // The page already sits between the clock and the bottom edge, and on iPhone
  // the keyboard's height counts that edge too.
  const edge = Platform.OS === "ios" ? insets.bottom : 0;
  const lift = kbVisible ? Math.max(0, kbHeight - edge) : 0;
  const resting = screenHeight - insets.top - edge;
  // The page's lower edge moves with the keys, frame by frame. As state it
  // jumped a whole keyboard once they were up, and stayed there a while after
  // they had gone.
  const keys = useKeyboardLiftValue(insets.bottom);
  const aboveKeys = useAnimatedStyle(() => ({ marginBottom: keys.value }));
  // Preserve room for the channel row and the composer on short screens.
  const tall = Math.max(84, Math.min(Math.round(width * 9 / 16), resting - 248 - BAR_HEIGHT));
  // Typing takes more than half of the screen away. The channel row folds up
  // and the picture gives what is left to the chat, both with the keys: with
  // them in place the typing box was squeezed to nothing, and Android then
  // pushed the whole page out of view to reach it.
  const height = lift > 0 ? Math.max(84, Math.min(tall, resting - lift - BAR_HEIGHT - TYPING_ROOM)) : tall;
  const infoHeight = useSharedValue(0);
  const infoFold = useAnimatedStyle(() => {
    if (!infoHeight.value) return { opacity: 1 };
    const left = Math.max(0, 1 - keys.value / FOLDED_AT);
    return { height: infoHeight.value * left, opacity: left };
  });
  const videoFold = useAnimatedStyle(() => {
    const typed = Math.min(1, keys.value / FOLDED_AT);
    const room = resting - keys.value - BAR_HEIGHT - infoHeight.value * (1 - typed) - TYPING_ROOM * typed;
    return { height: keys.value > 0 ? Math.max(84, Math.min(tall, room)) : tall };
  }, [resting, tall]);
  const [picked, setCountry] = useState<string | null>(null);
  const starred = useStarredChannelIds();
  // Choose the initial list once. Starring the first channel while
  // browsing All should never switch the entire strip to Favorites.
  useEffect(() => {
    if (!starred.loaded) return;
    setCountry(current => current === null
      ? (starred.ids.length ? TV_FILTER_STARRED : "all")
      : current === TV_FILTER_STARRED && !starred.ids.length ? "all" : current);
  }, [starred.loaded, starred.ids.length]);
  const country = picked ?? (starred.ids.length ? TV_FILTER_STARRED : "all");
  const [currentId, setCurrentId] = useState<string | null>(null);
  // A channel picked from search that the current list does not hold.
  const [pinned, setPinned] = useState<TVChannel | null>(null);

  const channels = useQuery({
    queryKey: ["tv-channels", country, "", country === TV_FILTER_STARRED ? starred.ids.join(",") : ""],
    queryFn: () => getTVChannelsByCountry(country, PAGE_LIMIT, starred.ids),
    staleTime: 5 * 60_000,
    // Wait for the stars to load so the first list is the right one.
    enabled: starred.loaded,
    placeholderData: (prev) => prev,
  });

  // Opened on one channel (the activity bar, a shared riftn.com/tv?c= link).
  // Until it is found no other channel starts in its place.
  const linked = useRoute<RouteProp<{ TV: { c?: string } | undefined }, "TV">>().params?.c;
  const [opening, setOpening] = useState(!!linked);
  const linkedChannel = useQuery({
    queryKey: ["tv-channel", linked],
    queryFn: async () => (await getTVChannelsByCountry(TV_FILTER_STARRED, 1, [linked!]))[0] ?? null,
    enabled: !!linked,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  useEffect(() => {
    if (!linked || linkedChannel.isPending) return;
    if (linkedChannel.data) {
      setPinned(linkedChannel.data);
      setCurrentId(linkedChannel.data.id);
    }
    setOpening(false);
  }, [linked, linkedChannel.isPending, linkedChannel.data]);
  const waiting = opening || channels.isPending;
  // The opening shape stays until there is a channel to show: this page's own
  // waiting rows came after it, a second placeholder in other places.
  useRouteBusy(waiting);

  const list = useMemo(() => {
    const data = channels.data ?? [];
    return pinned && !data.some((c) => c.id === pinned.id) ? [pinned, ...data] : data;
  }, [channels.data, pinned]);
  const found = currentId ? list.findIndex((c) => c.id === currentId) : -1;
  const index = found < 0 ? 0 : found;
  const channel = waiting ? null : list[index] ?? null;
  const previous = index > 0 ? list[index - 1] : null;
  const next = index < list.length - 1 ? list[index + 1] : null;

  // The picture, with the channels either side of it, on one sliding track.
  const x = useRef(new Animated.Value(0)).current;
  const sliding = useRef(false);
  const latest = useRef({ previous, next, width });
  latest.current = { previous, next, width };

  useLayoutEffect(() => {
    x.setValue(0);
    sliding.current = false;
  }, [channel?.id, x]);

  const go = useCallback((dir: 1 | -1) => {
    const target = dir === 1 ? latest.current.next : latest.current.previous;
    if (!target || sliding.current) return;
    sliding.current = true;
    Animated.timing(x, {
      toValue: -dir * latest.current.width,
      duration: MOTION.open,
      easing: SLIDE_EASING,
      useNativeDriver: true,
    }).start(() => setCurrentId(target.id));
  }, [x]);

  const settle = useCallback(() => {
    Animated.timing(x, { toValue: 0, duration: MOTION.quick, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [x]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) =>
      !sliding.current && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => {
      const { previous: before, next: after } = latest.current;
      // Nothing that way: the picture gives a little, then holds.
      const open = g.dx > 0 ? !!before : !!after;
      x.setValue(open ? g.dx : g.dx * 0.25);
    },
    onPanResponderRelease: (_, g) => {
      const far = Math.abs(g.dx) > latest.current.width * 0.22 || Math.abs(g.vx) > 0.5;
      const dir = g.dx < 0 ? 1 : -1;
      const target = dir === 1 ? latest.current.next : latest.current.previous;
      if (far && target) go(dir);
      else settle();
    },
    onPanResponderTerminate: settle,
  }), [go, settle, x]);

  // The strip follows the channel on screen.
  const stripRef = useRef<FlatList<TVChannel>>(null);
  useEffect(() => {
    if (!list.length) return;
    stripRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
  }, [index, list.length]);

  // A search pick plays in place: kept in the current list, or pinned ahead of it.
  const onSearchPick = useCallback((picked: TVChannel) => {
    setPinned(picked);
    setCurrentId(picked.id);
  }, []);
  const onFilter = useCallback((filter: string) => {
    setCountry(filter);
    setOpening(false);
    setPinned(null);
    setCurrentId(null);
  }, []);

  const share = useCallback(() => {
    if (!channel) return;
    const url = `https://riftn.com/tv?c=${encodeURIComponent(channel.id)}`;
    void shareWithRef(Platform.OS === "ios" ? { message: channel.name, url } : { message: `${channel.name} ${url}` });
  }, [channel]);

  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);

  return (
    <Reanimated.View
      className="bg-theme-neutrals-900"
      style={[styles.root, aboveKeys]}
    >
      <TVTopBar
        filter={country}
        currentId={channel?.id ?? null}
        top={BAR_HEIGHT}
        onBack={goBack}
        onFilter={onFilter}
        onSearchPick={onSearchPick}
      />
      <Reanimated.View style={[styles.videoWrap, videoFold]} {...pan.panHandlers}>
        {channel ? (
          <Animated.View style={[styles.track, { width: width * 3, marginLeft: -width, transform: [{ translateX: x }] }]}>
            <ChannelPoster channel={previous} width={width} height={height} />
            <ChannelPicture
              key={channel.id}
              channel={channel}
              width={width}
              height={height}
              onNext={next ? () => go(1) : undefined}
            />
            <ChannelPoster channel={next} width={width} height={height} />
          </Animated.View>
        ) : waiting ? (
          <View style={styles.center}>
            <LiveBufferRing size={52} />
          </View>
        ) : null}
      </Reanimated.View>

      {channel ? (
        <>
          <Reanimated.View style={[styles.fold, infoFold]}>
          <View onLayout={({ nativeEvent }) => { infoHeight.value = nativeEvent.layout.height; }} style={styles.infoRoom}>
          <ScenePane edge>
          <View style={styles.meta}>
            <ChannelLogo channel={channel} size={40} />
            <View style={styles.rowText}>
              <Text style={styles.playerTitle} numberOfLines={1}>{channel.name}</Text>
              <View style={styles.liveLine}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>{t("tv.live")}</Text>
                <Text style={styles.channelCountry} numberOfLines={1}>{channel.country}</Text>
              </View>
            </View>
            <StarButton channelId={channel.id} name={channel.name} size={20} />
            <Pressable
              onPress={share}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("tv.shareChannel")}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconPressed]}
            >
              <Icon name="Share2" size={20} color={theme.colors.neutrals[400]} />
            </Pressable>
          </View>

          <View style={styles.strip}>
            <FlatList
              ref={stripRef}
              data={list}
              horizontal
              keyExtractor={(c) => c.id}
              showsHorizontalScrollIndicator={false}
              initialNumToRender={8}
              maxToRenderPerBatch={6}
              windowSize={5}
              getItemLayout={(_, i) => ({ length: STRIP_ITEM, offset: STRIP_ITEM * i, index: i })}
              contentContainerStyle={{ paddingHorizontal: H_PADDING - 6 }}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => setCurrentId(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  accessibilityState={{ selected: item.id === channel.id }}
                  style={({ pressed }) => [styles.stripItem, { justifyContent: "center" }, pressed && styles.pressed]}
                >
                  <ChannelLogo channel={item} size={44} dim={item.id !== channel.id} />
                  {resting - tall > 360 && <Text numberOfLines={1} style={{ maxWidth: STRIP_ITEM - 4, fontSize: 11, marginTop: 4, color: "#fff" }}>{item.name}</Text>}
                </Pressable>
              )}
            />
          </View>
          </ScenePane>
          </View>
          </Reanimated.View>

          {/* Live chat fills the space under the strip, one room per channel. */}
          <MenuViewport>
            <ScenePane edge style={styles.chat}>
              <TVChatPanel
                key={channel.id}
                transparent
                channelId={channel.id}
                enabled
              />
            </ScenePane>
          </MenuViewport>
        </>
      ) : waiting ? (
        // The same rows, waiting: nothing moves when the channel arrives.
        <View pointerEvents="none" style={styles.chat}>
          <ScenePane edge style={styles.info}>
          <View style={styles.meta}>
            <View style={[styles.logo, { width: 40, height: 40 }]} />
            <View style={[styles.rowText, { gap: 8 }]}>
              <View style={[styles.waitingLine, { width: 112 }]} />
              <View style={[styles.waitingLine, { width: 72 }]} />
            </View>
          </View>
          <View style={[styles.strip, { flexDirection: "row", paddingHorizontal: H_PADDING - 6 }]}>
            {Array.from({ length: Math.ceil(width / STRIP_ITEM) }, (_, i) => (
              <View key={i} style={styles.stripItem}><View style={[styles.logo, { width: 44, height: 44 }]} /></View>
            ))}
          </View>
          </ScenePane>
          <ScenePane edge style={styles.chat} />
        </View>
      ) : channels.isLoadingError ? (
        <LoadErrorState art="tv" onRetry={channels.refetch} />
      ) : (
        <PageEmpty
          icon="tv"
          title={t("tv.noChannels")}
          action={country !== "all" ? <KitButton variant="quiet" label={t("tv.filterAll")} onPress={() => onFilter("all")} /> : undefined}
        />
      )}
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconBtn: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  iconPressed: { backgroundColor: "rgba(0,0,0,0.55)", transform: [{ scale: 0.97 }] },
  pressed: { opacity: 0.85 },

  videoWrap: { width: "100%", backgroundColor: "#000000", overflow: "hidden" },
  track: { flexDirection: "row" },
  poster: { alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#000000" },
  posterName: { color: "rgba(255,255,255,0.7)", fontSize: 13, fontWeight: "600" },
  pictureControls: { position: "absolute", right: 6, bottom: 6, flexDirection: "row", alignItems: "center" },
  videoFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 24,
  },
  fallbackActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  playerError: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textAlign: "center" },
  dim: { color: theme.colors.neutrals[400], fontSize: 12, textAlign: "center" },

  logo: {
    borderRadius: 10,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
    flexShrink: 0,
  },
  info: { marginTop: 8 },
  infoRoom: { paddingTop: 8 },
  fold: { overflow: "hidden", flexShrink: 0 },
  chat: { flex: 1, minHeight: 0 },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: H_PADDING,
    paddingRight: H_PADDING - 8,
    paddingTop: 12,
  },
  rowText: { flex: 1, minWidth: 0 },
  playerTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  liveLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  liveDot: { width: 6, height: 6, borderRadius: 999, backgroundColor: theme.colors.destructive },
  liveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  channelName: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  channelCountry: { color: theme.colors.neutrals[400], fontSize: 12, flexShrink: 1 },

  waitingLine: { height: 12, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.08)" },
  strip: { minHeight: 68, flexGrow: 0, flexShrink: 0, paddingVertical: 12 },
  stripItem: { width: STRIP_ITEM, alignItems: "center" },

  bar: {
    height: BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: H_PADDING - 6,
    paddingRight: H_PADDING,
  },
  chip: { height: 40, maxWidth: "46%", flexShrink: 0 },
  chipFill: {
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipFillOpen: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  chipText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  chipTextOpen: { color: "#111114" },
  backdrop: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 19 },
  /** Down to just above the page's lower edge, which rides on the keyboard. */
  dropdownRoom: { position: "absolute", left: H_PADDING, right: H_PADDING, bottom: 12, zIndex: 20 },
  dropdown: {
    maxHeight: "100%",
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: theme.colors.neutrals[800],
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  filterRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: H_PADDING,
  },
  filterHeading: {
    color: theme.colors.neutrals[400],
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: H_PADDING,
    paddingTop: 10,
    paddingBottom: 4,
  },
  filterRowRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  filterLabel: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  filterCount: { color: theme.colors.neutrals[400], fontSize: 12, fontVariant: ["tabular-nums"] },
  checkSlot: { width: 16, height: 16, alignItems: "center", justifyContent: "center" },
  searchWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  row: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: H_PADDING,
    paddingRight: H_PADDING - 8,
  },
  footerLink: { alignItems: "center", paddingVertical: 16 },
  footerLinkText: { color: theme.colors.neutrals[400], fontSize: 13, fontWeight: "600" },

  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 10 },
});
