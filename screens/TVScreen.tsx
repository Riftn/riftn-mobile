import { MenuViewport, useMenuBack } from "../components/Chat/MenuViewport";
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { usePersistentVideoPlayer } from '../hooks/usePersistentVideoPlayer';
import { PersistentVideoView } from '../components/common/PersistentVideoView';
import { isPictureInPicturePlayer, canStartVideo } from '../libs/pictureInPicture';
/**
 * TVScreen
 * ========
 * Native port of web's TVPage (/app/tv) + LiveTVSection: browse free live
 * channels by country, search by name, tap to watch.
 *
 * Streams are HLS (.m3u8) — the service filters out DRM and embed-only hosts
 * exactly as web does, so everything reaching this screen is playable by
 * expo-video natively. Playback failures auto-report through the same
 * `report-broken-channel` edge function web uses.
 *
 * The channel player supports native picture-in-picture and background audio.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  TextInput,
  Modal,
  Platform,
  useWindowDimensions,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { DeHubLoader } from "../components/DeHubLoader";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer, type VideoPlayer } from "expo-video";
import PictureInPictureButton from "../components/common/PictureInPictureButton";
import { configureForBackgroundPlayback, releaseBackgroundPlayback } from "../libs/audioSession";
import { FULLSCREEN_BUFFER_OPTIONS } from "../libs/videoBuffering";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { openExternalLink } from "../libs/links.utils";
import { TV_APP_URL } from "../libs/tvApp";
import { KitButton, PageEmpty, PageTabs } from "../components/page/PageKit";
import useKeyboard from "../hooks/useKeyboard";
import TVChatPanel from "../components/TV/TVChatPanel";
import { theme } from "../theme";
import { toastError } from "../libs/toast";
import { useTranslation } from "react-i18next";
import { useAppTheme } from '../context/ThemeContext';
import {
  getTVChannelsByCountry,
  searchTVChannels,
  getAvailableCountries,
  reportBrokenChannel,
  TV_FILTER_MOVIES,
  TV_FILTER_SPORTS,
  TV_FILTER_STARRED,
  type TVChannel,
} from "../services/liveTv.service";
import { toggleChannelStar, useStarredChannelIds } from "../libs/tvStarred";

const PAGE_LIMIT = 200;
const GRID_GAP = 10;
const H_PADDING = 16;

// ── Player ──────────────────────────────────────────────────────────────────

const ChannelPlayer: React.FC<{ channel: TVChannel | null; onClose: () => void }> = ({
  channel,
  onClose,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<VideoView>(null);
  const menuBack = useMenuBack(onClose);
  // Edge-to-edge Android ignores adjustResize, so the window does not shrink
  // when the keyboard opens — lift manually on both platforms, same as
  // LiveChatScreen/CommentSection.
  const { height: kbHeight, isVisible: kbVisible } = useKeyboard();

  const player: VideoPlayer = usePersistentVideoPlayer(channel?.streamUrl ?? null, (p) => {
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
    p.loop = false;
    p.bufferOptions = FULLSCREEN_BUFFER_OPTIONS;
    if (canStartVideo(p)) p.play();
  });

  useEffect(() => {
    setIsPlaying(player.playing);
    const sub = player.addListener("playingChange", ({ isPlaying }) => setIsPlaying(isPlaying));
    return () => sub.remove();
  }, [player]);

  useEffect(() => {
    if (!channel) return;
    configureForBackgroundPlayback().catch(() => {});
    return () => { releaseBackgroundPlayback().catch(() => {}); };
  }, [channel]);

  // A dead stream is the normal failure here — surface it and tell the backend,
  // which is how web keeps the verified channel list clean.
  useEffect(() => {
    if (!channel) {
      setFailed(false);
      return;
    }
    const sub = player.addListener("statusChange", ({ status, error }) => {
      if (status === "error" || error) {
        setFailed(true);
        void reportBrokenChannel(channel.id);
      }
    });
    return () => sub.remove();
  }, [channel, player]);

  return (
    <Modal
      visible={!!channel}
      animationType="slide"
      onRequestClose={menuBack.onRequestClose}
      supportedOrientations={["portrait", "landscape"]}
    >
      <View
        style={[
          styles.playerRoot,
          { paddingTop: insets.top, marginBottom: kbVisible ? kbHeight : 0 },
        ]}
      >
        <View style={styles.playerHeader}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t("tv.closePlayer")}
          >
            <Icon name="ChevronDown" size={24} color="#FFFFFF" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.playerTitle} numberOfLines={1}>
              {channel?.name}
            </Text>
            <Text style={styles.playerCountry} numberOfLines={1}>
              {channel?.country}
            </Text>
          </View>
          {!!channel && <StarButton channelId={channel.id} name={channel.name} size={22} />}
          <PictureInPictureButton videoRef={videoRef} />
        </View>

        <View style={[styles.videoWrap, { height: Math.round((width * 9) / 16) }]}>
          {failed ? (
            <View style={styles.videoFallback}>
              <Icon name="TriangleAlert" size={30} color={theme.colors.destructive} />
              <Text style={styles.playerError}>{t("tv.notBroadcasting")}</Text>
              <Text style={styles.dim}>{t("tv.reportedAutomatically")}</Text>
            </View>
          ) : (
            <PersistentVideoView
              ref={videoRef}
              allowsPictureInPicture
              startsPictureInPictureAutomatically={!!channel && isPlaying}
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              fullscreenOptions={{ enable: true }}
              nativeControls
            />
          )}
        </View>

        {/* Live chat fills the space under the 16:9 box. Mounted only while a
            channel is open so the realtime subscription follows the modal.
            expo-video's native fullscreen presents its own view controller, so
            this is portrait-only by construction.
            The modal runs edge to edge, and on Android the keyboard height
            leaves out the nav bar, so the composer keeps its nav-bar padding
            while typing. iOS counts the home indicator in the keyboard height,
            so only there is the padding dropped. */}
        {!!channel && (
          <MenuViewport backRef={menuBack.backRef}>
            <TVChatPanel
              channelId={channel.id}
              enabled={!!channel}
              bottomInset={kbVisible && Platform.OS === "ios" ? 0 : insets.bottom}
              onClosePlayer={onClose}
            />
          </MenuViewport>
        )}
      </View>
    </Modal>
  );
};

// ── Star ("Your channels") ─────────────────────────────────────────────────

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
      style={styles.starBtn}
    >
      <View style={styles.starInner}>
        <Icon
          name="Star"
          size={size}
          color={starred ? "#FFFFFF" : "rgba(255,255,255,0.7)"}
          fill={starred ? "#FFFFFF" : "none"}
        />
      </View>
    </Pressable>
  );
};

// ── Channel card ────────────────────────────────────────────────────────────

const ChannelCard: React.FC<{ channel: TVChannel; width: number; onPress: () => void }> = ({
  channel,
  width,
  onPress,
}) => {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  return (
  <Pressable
    style={({ pressed }) => [styles.card, skin?.material === 'glass' && skin.card, { width }, pressed && { opacity: 0.85 }]}
    onPress={onPress}
  >
    <View style={[styles.logoWrap, { height: Math.round(width * 0.62) }]}>
      {channel.logo ? (
        <Image
          source={{ uri: channel.logo }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          transition={150}
        />
      ) : (
        <Icon name="Tv" size={26} color={theme.colors.neutrals[700]} />
      )}
      <View style={styles.livePill}>
        <View style={styles.liveDot} />
        <Text style={styles.liveText}>{t("tv.live")}</Text>
      </View>
      <View style={styles.cardStar}>
        <StarButton channelId={channel.id} name={channel.name} size={18} />
      </View>
    </View>
    <View style={{ padding: 8 }}>
      <Text style={styles.channelName} numberOfLines={1}>
        {channel.name}
      </Text>
      <Text style={styles.channelCountry} numberOfLines={1}>
        {channel.country}
      </Text>
    </View>
  </Pressable>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

export default function TVScreen() {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();

  const [picked, setCountry] = useState<string | null>(null);
  const starred = useStarredChannelIds();
  // Opens on "Your channels" for anyone who has starred some; falls back to
  // All once the last star is gone.
  const country =
    picked === null
      ? starred.ids.length ? TV_FILTER_STARRED : "all"
      : picked === TV_FILTER_STARRED && !starred.ids.length ? "all" : picked;
  const [search, setSearch] = useSurfaceDraft("screens/TVScreen.tsx:search", "");
  const searchMaterial = useSearchFieldMaterial();
  const [debounced, setDebounced] = useState("");
  const [playing, setPlaying] = useState<TVChannel | null>(null);

  // Searching hits the whole channel set, so debounce it — unlike the country
  // filter, which is a cheap in-memory partition.
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(id);
  }, [search]);

  const countries = useQuery({
    queryKey: ["tv-countries"],
    queryFn: getAvailableCountries,
    staleTime: 5 * 60_000,
  });

  const channels = useQuery({
    queryKey: ["tv-channels", country, debounced, country === TV_FILTER_STARRED ? starred.ids.join(",") : ""],
    queryFn: () =>
      debounced.trim()
        ? searchTVChannels(debounced, PAGE_LIMIT)
        : getTVChannelsByCountry(country, PAGE_LIMIT, starred.ids),
    staleTime: 5 * 60_000,
    // Wait for the stars to load so the first list is the right one.
    enabled: starred.loaded,
    placeholderData: (prev) => prev,
  });

  const cardWidth = (screenW - H_PADDING * 2 - GRID_GAP) / 2;

  const onRefresh = useCallback(() => {
    void countries.refetch();
    void channels.refetch();
  }, [countries, channels]);

  // All, then Your channels (once anything is starred), Movies, Sports, then
  // the countries. Country names come from the data; the pinned ones are ours.
  const countryPills = useMemo(() => {
    const base = (countries.data ?? []).slice(0, 40).map((c) => ({
      ...c,
      label:
        c.id === "all" ? t("tv.filterAll")
          : c.id === TV_FILTER_MOVIES ? t("tv.filterMovies")
            : c.id === TV_FILTER_SPORTS ? t("tv.filterSports")
              : c.label,
    }));
    if (!starred.ids.length || !base.length) return base;
    const [all, ...rest] = base;
    return [all, { id: TV_FILTER_STARRED, label: t("tv.filterYourChannels"), count: starred.ids.length }, ...rest];
  }, [countries.data, starred.ids.length, t]);

  return (
    <View className="bg-theme-neutrals-900" style={styles.root}>
      <ScreenHeader
        icon="tv"
        title={t("nav.tv")}
        rightContent={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("settings.tvApp")}
            onPress={() => { void openExternalLink(TV_APP_URL); }}
            hitSlop={10}
            style={styles.headerBtn}
          >
            <Icon name="Download" size={20} color="#FFFFFF" />
          </Pressable>
        }
        subtitle={
          countries.data?.[0]?.count
            ? t("tv.channelCount", { count: countries.data[0].count })
            : t("tv.subtitle")
        }
      />

      <View style={[styles.searchWrap, skin?.material === 'glass' && skin.card, searchMaterial.surface]}>
        <Icon name="Search" size={15} color={theme.colors.neutrals[400]} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("tv.searchPlaceholder")}
          placeholderTextColor={theme.colors.neutrals[500]}
          style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
          onFocus={searchMaterial.onFocus}
          onBlur={searchMaterial.onBlur}
          returnKeyType="search"
        />
        {search.length > 0 && (
          <Pressable
            onPress={() => setSearch.complete(search, "")}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.clearSearch")}
          >
            <Icon name="X" size={15} color={theme.colors.neutrals[400]} />
          </Pressable>
        )}
      </View>

      {/* Wrapped in a plain View: RN gives horizontal scrollers flexGrow 1,
          so the strip would otherwise take height from the loader and grid. */}
      {!debounced.trim() && (
        <View style={styles.chipScroll}>
          <PageTabs
            size="sm"
            value={country}
            onChange={setCountry}
            tabs={countryPills.map((c) => ({ id: c.id, label: c.label, count: c.count }))}
            style={{ paddingVertical: 10 }}
          />
        </View>
      )}

      {channels.isPending ? (
        <View style={styles.center}>
          <DeHubLoader size={56} />
        </View>
      ) : channels.isError ? (
        <PageEmpty
          title={t("tv.loadFailed")}
          action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => channels.refetch()} />}
        />
      ) : (
        <FlatList
          data={channels.data ?? []}
          keyExtractor={(c) => c.id}
          numColumns={2}
          columnWrapperStyle={{ gap: GRID_GAP }}
          renderItem={({ item }) => (
            <ChannelCard channel={item} width={cardWidth} onPress={() => setPlaying(item)} />
          )}
          contentContainerStyle={{
            paddingHorizontal: H_PADDING,
            paddingBottom: insets.bottom + 24,
            gap: GRID_GAP,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <DeHubRefreshControl
              refreshing={channels.isRefetching}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          ListEmptyComponent={
            <PageEmpty icon="tv" title={debounced ? t("tv.noSearchResults") : t("tv.noChannels")} />
          }
        />
      )}

      <ChannelPlayer channel={playing} onClose={() => setPlaying(null)} />
      <DeHubRefreshMark refreshing={channels.isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBtn: { padding: 6 },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    marginHorizontal: H_PADDING,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },


  cardStar: { position: "absolute", top: 4, right: 4 },
  starBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  starInner: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  card: {
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  logoWrap: {
    width: "100%",
    backgroundColor: "#0A0A0A",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  livePill: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  liveDot: { width: 5, height: 5, borderRadius: 999, backgroundColor: theme.colors.destructive },
  liveText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  channelName: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  channelCountry: { color: theme.colors.neutrals[400], fontSize: 12, marginTop: 2 },

  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 60, gap: 10 },
  dim: { color: theme.colors.neutrals[400], fontSize: 12, textAlign: "center" },

  playerRoot: { flex: 1, backgroundColor: "#000000" },
  playerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  playerTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  playerCountry: { color: theme.colors.neutrals[400], fontSize: 12, marginTop: 1 },
  videoWrap: { width: "100%", backgroundColor: "#000000" },
  videoFallback: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 24,
  },
  playerError: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textAlign: "center" },
});
