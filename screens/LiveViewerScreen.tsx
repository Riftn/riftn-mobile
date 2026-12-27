import React, { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { View, StatusBar, Platform, StyleSheet } from "react-native";
import LiveLoadingPoster from "../components/LiveViewer/LiveLoadingPoster";
import Animated, { SlideInDown, SlideInUp } from "react-native-reanimated";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import LiveStreamPlayer from "../components/VideoPlayer/LiveStreamPlayer";
import type { LiveStreamEntity } from "../services/live.service";
import type { OpenFrom } from "../libs/videoOpening";
import { buildCdnPath } from "../libs/misc";
import { isStreamLive } from "../libs/live-status";
import { livePicture } from "../libs/live-duo";
import { DarkRoomProvider, useAppTheme } from "../context/ThemeContext";
import { holdDarkRoom } from "../libs/darkRoomOpen";
import { coverThemeBackdrop } from "../libs/themeBackdrop";
import { setNavigationBarDarkIcons } from "../modules/system-bars";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Only a private live needs it, so no other live pays for it. */
const PrivateLiveDoor = lazy(() => import("../components/LiveViewer/PrivateLiveDoor"));

/** Read when a second live is picked, in place: a lazy one would show black first. */
const liveDuoRoom = () =>
  (require("../components/LiveViewer/duo/LiveDuoRoom") as typeof import("../components/LiveViewer/duo/LiveDuoRoom")).default;

/** The picture the streamer picked, and nothing the live itself drew. */
const liveCoverUrl = (stream: LiveStreamEntity) => {
  const raw = stream.thumbnail || stream.thumbnailUrl;
  return raw ? (raw.startsWith("http") ? raw : buildCdnPath(raw)) : null;
};

type RouteParams = {
  startWithControlsHidden?: boolean;
  tokenId?: string | number;
  streamKey?: string;
  streamId?: string;
  playbackId?: string;
  nft?: any;
  accessInfo?: any;
  /** The picture the tapped card showed, drawn while the live connects. */
  poster?: string;
  /** That picture at the card's own size, on screen at once (LiveLoadingPoster). */
  card?: OpenFrom;
  /** Set by a swipe between lives: 1 came from below, -1 from above. */
  swipeFrom?: 1 | -1;
};

// Stream ids are Mongo ObjectIds. A post's tokenId is a small number, and
// handing one to the stream API reads as "Stream Offline".
const isStreamId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-f0-9]{24}$/i.test(id);

/**
 * LiveViewerScreen – immersive fullscreen wrapper around LiveStreamPlayer.
 *
 * All join/leave socket logic lives exclusively inside LiveStreamPlayer so
 * there is exactly one source of truth and no duplicate emissions.
 */
const LiveViewerScreen: React.FC = () => {
  const route = useRoute<any>();
  const params = (route.params || {}) as RouteParams;
  // Live is a dark room in every theme, and only this screen is: the app
  // keeps its saved theme underneath. Switching the whole app to dark while a
  // live was open redrew every screen under it, and leaving redrew them all
  // again, which left Home dark and frozen for seconds in System Light.
  // `dark-surface` keeps the colours dark, DarkRoomProvider what reads the theme.
  const { isLight } = useAppTheme();
  // The window pads the room above Android's system buttons, and the theme's
  // wallpaper showed in that strip under a live. Paint it black: the room is
  // full screen, nothing of the theme belongs around it (owner 12-19).
  const { bottom: navInset } = useSafeAreaInsets();
  // The room is opaque black. The theme's live scene kept drawing behind it
  // for the whole broadcast, unseen, on top of decoding the picture.
  useFocusEffect(useCallback(() => coverThemeBackdrop(), []));
  // The picture extends behind the status bar. Keep the root strip under
  // the gesture bar dark in System Light, with light icons on Android.
  useFocusEffect(
    useCallback(() => {
      if (!isLight) return;
      const release = holdDarkRoom();
      if (Platform.OS === "android") void setNavigationBarDarkIcons(false);
      return () => {
        release();
        if (Platform.OS === "android") void setNavigationBarDarkIcons(true);
      };
    }, [isLight])
  );

  // Resolve the real stream ID from multiple possible sources
  const known = [
    params.streamId,
    (params.nft as any)?.stream?._id,
    (params.nft as any)?.stream?.id,
    (params.nft as any)?._id,
  ].find(isStreamId) ?? null;

  // Notifications and pushes only carry the post. Look its stream up.
  const lookupToken =
    known ? null : params.tokenId ?? (params.streamId && /^\d+$/.test(params.streamId) ? params.streamId : null);
  const [resolved, setResolved] = useState<{ token: string; streamId: string | null; nft: any } | null>(null);
  useEffect(() => {
    if (lookupToken == null) return;
    let cancelled = false;
    // Required lazily, like libs/openLiveTarget, so this screen does not pull
    // the API client in under tests.
    const { getNFT } = require("../services/nft.service");
    getNFT(lookupToken)
      .then((res: any) => {
        if (cancelled) return;
        const nft = res?.result;
        const id = [nft?.stream?._id, nft?.stream?.id].find(isStreamId) ?? null;
        setResolved({ token: String(lookupToken), streamId: id, nft });
      })
      .catch(() => {
        if (!cancelled) setResolved({ token: String(lookupToken), streamId: null, nft: null });
      });
    return () => {
      cancelled = true;
    };
  }, [lookupToken]);

  const looked = lookupToken != null && resolved?.token === String(lookupToken) ? resolved : null;
  const waiting = lookupToken != null && !looked;
  const streamId = known ?? looked?.streamId ?? null;
  const tokenId = params.tokenId ?? (looked ? Number(looked.token) : undefined);
  const nft = params.nft ?? looked?.nft ?? undefined;

  // A private live this viewer is not in: its door stands where the player
  // would. The player mounts afresh once they are let in, chat and all.
  const [shut, setShut] = useState<LiveStreamEntity | null>(null);
  const reopen = useCallback(() => setShut(null), []);
  const door = shut && streamId ? shut : null;

  // Two lives side by side stand in for the player, and hand back to it.
  const navigation = useNavigation<any>();
  const [duo, setDuo] = useState<{ main: LiveStreamEntity; partner: LiveStreamEntity } | null>(null);
  const openDuo = useCallback((main: LiveStreamEntity, partner: LiveStreamEntity) => setDuo({ main, partner }), []);
  const closeDuo = useCallback((kept: LiveStreamEntity) => {
    setDuo(null);
    // Its own page draws this picture until it has the first frame.
    const poster = livePicture(kept);
    if (kept._id === streamId) return navigation.setParams({ poster, swipeFrom: undefined });
    navigation.setParams({
      streamId: kept._id,
      tokenId: kept.tokenId,
      streamKey: undefined,
      playbackId: undefined,
      nft: undefined,
      accessInfo: undefined,
      poster,
      title: undefined,
      description: undefined,
      minter: undefined,
      createdAt: undefined,
      swipeFrom: undefined,
      startWithControlsHidden: undefined,
    });
  }, [navigation, streamId]);

  const LiveDuoRoom = duo ? liveDuoRoom() : null;

  return (
    <DarkRoomProvider>
    <View className="dark-surface" style={styles.room}>
      {Platform.OS === "android" && navInset > 0 ? (
        <View pointerEvents="none" style={[styles.navStrip, { bottom: -navInset, height: navInset }]} />
      ) : null}
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent={Platform.OS === "android"}
      />
      {waiting ? (
        <LiveLoadingPoster uri={params.poster} card={params.card} />
      ) : door && streamId ? (
        <Suspense fallback={<View style={styles.room} />}>
          <PrivateLiveDoor
            streamId={streamId}
            view={door.privateLive}
            host={door.account ?? nft?.minterUser ?? { address: door.address }}
            title={door.title?.trim() || undefined}
            cover={liveCoverUrl(door)}
            ended={!isStreamLive(door)}
            onOpened={reopen}
          />
        </Suspense>
      ) : duo && LiveDuoRoom ? (
        <LiveDuoRoom main={duo.main} partner={duo.partner} onClose={closeDuo} />
      ) : (
        <Animated.View
          key={streamId ?? params.streamId ?? tokenId}
          style={styles.room}
          // A swipe slides the next live in from the side it came from.
          entering={params.swipeFrom === 1 ? SlideInDown.duration(240) : params.swipeFrom === -1 ? SlideInUp.duration(240) : undefined}
        >
          <LiveStreamPlayer
            {...params}
            tokenId={tokenId}
            nft={nft}
            streamId={streamId ?? params.streamId}
            onShut={setShut}
            onWatchTwo={openDuo}
          />
        </Animated.View>
      )}
    </View>
    </DarkRoomProvider>
  );
};

// The page colour by value: a class colour here is drawn through System
// Light's colour pass, which reads it light on Android.
const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: "#000" },
  navStrip: { position: "absolute", left: 0, right: 0, backgroundColor: "#000" },
});

export default LiveViewerScreen;
