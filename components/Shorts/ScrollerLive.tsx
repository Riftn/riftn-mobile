import { useHomePostFilter } from '../../hooks/useHomePostFilter';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { GestureDetector } from "react-native-gesture-handler";
import { useHorizontalScrollGuard } from "../../context/PagerGestureContext";
import { isStreamLive, sortLiveThenReplays } from "../../libs/live-status";
import { liveThumbnailFor } from "../../libs/live-ingest";
import { buildCdnPath } from "../../libs/misc";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { DarkRoomProvider } from "../../context/ThemeContext";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { liveStreamRows, liveStreamsQuery } from "../../hooks/useLiveStreams";
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../../libs/blocked-authors";
import { swipeRooms } from "../../libs/live-swipe-rooms";
import { getAvatarUrl } from "../../libs/misc";
import { useFeedPlaybackAllowed } from "../../libs/visualActivity";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TAB_BAR_PILL_HEIGHT } from "../../navigation/tabBarLayout";
import Reanimated, { Easing, FadeIn, FadeInDown } from "react-native-reanimated";
import Avatar from "../common/Avatar";
import LiveRipple from "../common/LiveRipple";
import LiveLoadingPoster from "../LiveViewer/LiveLoadingPoster";
import Icon from "../ui/Icon";

type Room = { streamId: string; tokenId?: number; poster?: string };
// Empty screen arrives in three quick steps: picture, line, buttons.
const enter = (delay: number) => FadeInDown.duration(280).delay(delay).easing(Easing.bezier(0.25, 0.8, 0.25, 1)).withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] });
const RoomList = Animated.FlatList as unknown as typeof FlatList;

type Replay = { id: string; tokenId?: number; title: string; name: string; thumb?: string };

/** Ended public broadcasts with a ready recording, newest first. */
function recentReplays(rows: any[], blocked: (address?: string) => boolean): Replay[] {
  return sortLiveThenReplays(rows.filter(Boolean)).filter(row => !isStreamLive(row) &&
    row.recording?.status === "ready" && !!row.recording?.url &&
    !blocked(row.address) && !blocked(row.account?.address) &&
    !row.isPPV && !row.isLockContent && !row.isPrivate && !row.isUnlisted && !row.plansDetails?.length &&
    (!row.visibility || row.visibility === "public"))
    .slice(0, 10).map((row, i) => {
      const account = row.account || row.streamer;
      const raw: string | undefined = row.thumbnail || row.thumbnailUrl;
      const thumb = raw ? (raw.startsWith("http") ? raw : buildCdnPath(raw) ?? undefined) : liveThumbnailFor(row) ?? undefined;
      return { id: String(row._id || row.streamId || i), tokenId: row.tokenId, title: row.title || "",
        name: account?.displayName || account?.username || "", thumb };
    });
}

/** A sideways row inside the pager: its drags scroll the row, not the pages. */
function GuardedRow({ children }: { children: React.ReactElement }) {
  const guard = useHorizontalScrollGuard();
  return guard ? <GestureDetector gesture={guard}>{children}</GestureDetector> : children;
}

export function ScrollerRoom({ room, active, height, preview, onClose }: {
  room: Room; active: boolean; height: number; preview?: boolean; onClose: () => void;
}) {
  const allowed = useFeedPlaybackAllowed();
  // Only the visible room owns a decoder and a chat connection. The first
  // swipe reveals its controls without restarting the stream.
  const playing = useSettledAutoplay(allowed && active, room.streamId, 120);
  const Player: typeof import("../VideoPlayer/LiveStreamPlayer").default | null =
    playing ? require("../VideoPlayer/LiveStreamPlayer").default : null;
  return (
    <View className="dark-surface" style={{ height, backgroundColor: "#000" }}>
      {Player ? (
        <DarkRoomProvider>
          <Player key={room.streamId} streamId={room.streamId} tokenId={room.tokenId}
            poster={room.poster} onCloseRoom={onClose} roomPreview={preview} />
        </DarkRoomProvider>
      ) : <LiveLoadingPoster uri={room.poster} />}
    </View>
  );
}

export default function ScrollerLive({ active, onClose }: { active: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const user = useUser();
  const avatar = user?.avatarImageUrl || user?.avatarUrl;
  const { requireAuth } = useAuthActions();
  const navigation = useNavigation<any>();
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const offset = useRef(0);
  const query = useQuery({ ...liveStreamsQuery, enabled: active, refetchOnMount: "always", refetchInterval: active ? 60_000 : false });
  const blockedVersion = useBlockedAuthorsVersion();
  const publicPost = useHomePostFilter();
  const rooms = useMemo(() => swipeRooms(liveStreamRows(query.data).filter(publicPost), isAuthorBlocked), [query.data, blockedVersion, publicPost]);
  const replays = useMemo(() => rooms.length ? [] : recentReplays(liveStreamRows(query.data).filter(publicPost), isAuthorBlocked),
    [rooms.length, query.data, blockedVersion, publicPost]);
  const openReplay = (r: Replay) => navigation.navigate(ScreenNames.LiveViewer, {
    streamId: r.id, isLive: false, ...(r.tokenId != null ? { tokenId: r.tokenId } : {}), ...(r.thumb ? { poster: r.thumb } : {}),
  });
  const list = useRef<FlatList<Room>>(null);
  const intro = Math.min(height / 2, rooms.length ? 112 : 44);
  const openSetup = () => requireAuth(() => navigation.navigate(ScreenNames.Upload, { live: true }));
  const firstRoom = rooms[0]?.streamId;
  const firstTitle = useMemo(() => firstRoom && liveStreamRows(query.data)
    .find(row => (row?._id ?? row?.streamId) === firstRoom)?.title, [query.data, firstRoom]);
  // Keep the picture centred in the visible part of the room during the
  // first swipe. The video surface stays mounted at its full playback size.
  const scrollY = useRef(new Animated.Value(0)).current;
  useEffect(() => { scrollY.setValue(0); }, [height, scrollY]);
  const trackRoom = useMemo(() => Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
        setIndex(Math.max(0, Math.round((offset.current - intro) / Math.max(1, height))));
      },
    },
  ), [height, intro, scrollY]);
  const lift = useMemo(() => scrollY.interpolate({
    inputRange: [0, Math.max(1, intro)], outputRange: [-intro / 2, 0], extrapolate: "clamp",
  }), [scrollY, intro]);
  const visibleRooms = useMemo(() => expanded ? rooms : rooms.slice(0, 1), [expanded, rooms]);
  const stops = useMemo(() => [0, ...visibleRooms.map((_, i) => intro + height * i)], [intro, height, visibleRooms]);
  const settle = (y: number) => {
    if (y <= 1) setExpanded(false);
    else if (y >= intro - 1) setExpanded(true);
  };
  const discover = t("nav.groups.discover") + " " + t("feed.live").toUpperCase();
  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => back.remove();
  }, [onClose]));

  return (
    <View className="dark-surface" style={s.root} onLayout={e => {
      const next = e.nativeEvent.layout.height;
      if (next !== height) { setHeight(next); setIndex(0); setExpanded(false); offset.current = 0; }
    }}>
      {height > 0 && <RoomList<Room>
        key={height}
        ref={list}
        data={visibleRooms}
        extraData={active}
        keyExtractor={room => room.streamId}
        showsVerticalScrollIndicator={false}
        snapToOffsets={stops}
        disableIntervalMomentum
        decelerationRate="fast"
        initialNumToRender={2}
        windowSize={5}
        getItemLayout={(_, i) => ({ index: i, length: height, offset: intro + height * i })}
        onScroll={trackRoom}
        onTouchStart={() => settle(offset.current)}
        onScrollEndDrag={e => settle(e.nativeEvent.contentOffset.y)}
        onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={32}
        ListHeaderComponent={
          <View style={[s.intro, { height: intro }]}>
            <Text accessibilityRole="header" numberOfLines={1} style={s.heading}>{discover}</Text>
            {!!rooms.length && <Pressable accessibilityRole="button" accessibilityLabel={t("upload.goLive")} style={s.go}
              onPress={openSetup}>
              <View>
                <Avatar uri={avatar ? getAvatarUrl(avatar, 120) : undefined} size={34} radius={17} name={user?.username} />
                <View style={s.camera}><Icon name="Video" size={12} color="#fff" /></View>
              </View>
              <Text numberOfLines={1} style={s.label}>{t("upload.goLive")}</Text>
            </Pressable>}
            {!!rooms.length && <Pressable accessibilityRole="button" accessibilityLabel={firstTitle || t("liveShorts.live")} style={s.handle}
              onPress={() => list.current?.scrollToOffset({ offset: intro, animated: true })}>
              <View style={s.details}>
                <Text numberOfLines={1} style={s.badge}>{t("feed.live").toUpperCase()}</Text>
                {!!firstTitle && <Text numberOfLines={1} style={s.title}>{firstTitle}</Text>}
              </View>
              <Icon name="ChevronUp" size={18} color="#ddd" />
            </Pressable>}
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} style={s.close}>
              <Icon name="X" size={24} color="#fff" />
            </Pressable>
          </View>
        }
        ListEmptyComponent={<View style={[s.center, { minHeight: height - intro }]}>
          {height - intro >= 340 && <Reanimated.View entering={enter(0)} style={s.orbit}>
            <LiveRipple size={96} radius={48}>
              <View style={s.ring}>
                <Avatar uri={avatar ? getAvatarUrl(avatar, 240) : undefined} size={76} radius={38} name={user?.username} />
              </View>
            </LiveRipple>
          </Reanimated.View>}
          <Reanimated.View entering={enter(60)} style={s.status}>
            {query.isPending ? <ActivityIndicator color="#fff" /> :
              <Reanimated.Text entering={FadeIn.duration(200)} accessibilityRole="header" style={s.empty}>{query.isError ? t("common.retry") : t("live.noLiveStreams")}</Reanimated.Text>}
          </Reanimated.View>
          <Reanimated.View entering={enter(120)} style={s.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("upload.goLive")} onPress={openSetup}
              style={({ pressed }) => [s.start, pressed && { opacity: 0.75 }]}>
              <Icon name="Video" size={20} color="#fff" />
              <Text style={s.startText}>{t("upload.goLive")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.refresh")}
              disabled={query.isFetching} onPress={() => void query.refetch()} style={s.refresh}>
              {query.isFetching && !query.isPending ? <ActivityIndicator color="#fff" /> : <Icon name="RefreshCw" size={19} color="#fff" />}
            </Pressable>
          </Reanimated.View>
          {replays.length > 0 && <Reanimated.View entering={enter(180)} style={s.recent}>
            <Text accessibilityRole="header" style={s.recentTitle}>{t("live.progress.recentTitle")}</Text>
            <GuardedRow>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.recentRow}>
                {replays.map(r => (
                  <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={r.title || r.name} onPress={() => openReplay(r)}
                    style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
                    <View style={s.thumb}>
                      {!!r.thumb && <Image source={{ uri: r.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />}
                      <View style={s.replayTag}><Icon name="Play" size={12} color="#fff" /></View>
                    </View>
                    <Text numberOfLines={1} style={s.cardTitle}>{r.title || r.name}</Text>
                    {!!r.name && !!r.title && <Text numberOfLines={1} style={s.cardName}>{r.name}</Text>}
                  </Pressable>
                ))}
              </ScrollView>
            </GuardedRow>
          </Reanimated.View>}
        </View>}
        renderItem={({ item, index: i }) => (
          <View style={{ height, overflow: "hidden" }}>
            <Animated.View style={i === 0 && { transform: [{ translateY: lift }] }}>
              <ScrollerRoom room={item} height={height} active={active && i === Math.min(index, visibleRooms.length - 1)}
                preview={!expanded} onClose={onClose} />
            </Animated.View>
          </View>
        )}
      />}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, marginBottom: TAB_BAR_PILL_HEIGHT, backgroundColor: "#000" },
  center: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 16, gap: 16 },
  recent: { alignSelf: "stretch", marginHorizontal: -20, marginTop: 12, gap: 8 },
  recentTitle: { color: "#fff", fontSize: 14, fontWeight: "700", paddingHorizontal: 12 },
  recentRow: { paddingHorizontal: 12, gap: 8 },
  card: { width: 132 },
  thumb: { width: 132, height: 176, borderRadius: 10, overflow: "hidden", backgroundColor: "#18181c", justifyContent: "flex-end", padding: 6 },
  replayTag: { width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  cardTitle: { color: "#fff", fontSize: 13, fontWeight: "600", marginTop: 6 },
  cardName: { color: "rgba(255,255,255,0.64)", fontSize: 12, marginTop: 2 },
  orbit: { width: 140, height: 140, borderRadius: 70, borderWidth: 1, borderColor: "#481127", backgroundColor: "#120509", alignItems: "center", justifyContent: "center" },
  ring: { padding: 8, borderRadius: 48, borderWidth: 2, borderColor: "#fa215f", backgroundColor: "#000" },
  status: { minHeight: 28, justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  start: { minHeight: 48, flexShrink: 1, minWidth: 152, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 24, backgroundColor: "#da124c", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  startText: { color: "#fff", fontSize: 16, fontWeight: "700", flexShrink: 1, textAlign: "center" },
  refresh: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#232327", alignItems: "center", justifyContent: "center" },
  intro: { backgroundColor: "#000", paddingHorizontal: 12 },
  heading: { color: "#fff", fontSize: 17, fontWeight: "700", textAlign: "center", lineHeight: 44, marginHorizontal: 44 },
  go: { position: "absolute", bottom: 10, left: 12, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 7, height: 48, width: "38%", borderRadius: 24, backgroundColor: "#202024" },
  camera: { position: "absolute", bottom: -2, right: -2, width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: "#000", backgroundColor: "#ff1765", alignItems: "center", justifyContent: "center" },
  label: { fontWeight: "700", fontSize: 13, color: "#fff", flexShrink: 1 },
  empty: { fontSize: 20, color: "#fff", fontWeight: "700", textAlign: "center" },
  close: { position: "absolute", top: 0, right: 6, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  handle: { position: "absolute", bottom: 10, left: "46%", right: 12, height: 48, flexDirection: "row", alignItems: "center", gap: 6 },
  details: { flex: 1, gap: 3, alignItems: "flex-start" },
  badge: { color: "#fff", backgroundColor: "#db1250", fontSize: 10, fontWeight: "800", paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: "hidden" },
  title: { color: "#fff", fontSize: 13, fontWeight: "600" },
});
