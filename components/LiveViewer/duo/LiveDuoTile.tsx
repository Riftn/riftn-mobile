/** One of the two lives watched side by side: its picture and the few buttons on it. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { VideoView } from "expo-video";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Icon from "../../ui/Icon";
import Avatar from "../../common/Avatar";
import NameBadge from "../../common/NameBadge";
import { LiveDot } from "../../common/LiveDot";
import { MediaControlIcon } from "../../common/MediaControlGlyph";
import LiveVideoGifts from "../../common/LiveVideoGifts";
import ReactionOverlay from "../../LiveProducer/ReactionOverlay";
import FirstFramePoster from "../../VideoPlayerCore/FirstFramePoster";
import { useFirstPicture } from "../../../hooks/useFirstPicture";
import LiveBufferRing from "../LiveBufferRing";
import LiveLoadingPoster from "../LiveLoadingPoster";
import LiveWebRtcView from "../LiveWebRtcView";
import type { ReactionFlow } from "../../../hooks/useReactions";
import { useLiveEnded } from "../../../hooks/useLiveEnded";
import { useLivePaused } from "../../../hooks/useLivePaused";
import { usePersonName } from "../../../hooks/usePersonName";
import { usePlaybackRecovery } from "../../../hooks/usePlaybackRecovery";
import { usePlaybackWait } from "../../../hooks/usePlaybackWait";
import { useStreamPresence } from "../../../hooks/useStreamPresence";
import { useWhepStream } from "../../../hooks/useWhepStream";
import { formatCount } from "../../../libs/format-count";
import { liveHost, livePicture } from "../../../libs/live-duo";
import type { DuoBox } from "../../../libs/live-duo-layout";
import { rememberLiveShape } from "../../../libs/live-frame-size";
import { hlsUrlFor, isBigEvent } from "../../../libs/live-ingest";
import { getAvatarUrl } from "../../../libs/misc";
import { canStartVideo } from "../../../libs/pictureInPicture";
import { isSharedLivePlayerPlaying, isSharedLiveReady, markBigEventLive, sharedLivePlayerHolders, useSharedLivePlayer } from "../../../libs/sharedLivePlayer";
import { useCallInProgress, visualActivity } from "../../../libs/visualActivity";
import { watchingNow } from "../../../libs/viewers.util";
import { isRealPicture } from "../../../libs/whep-memory";
import type { LiveStreamEntity } from "../../../services/live.service";

type Size = { width: number; height: number };
const MOVE = { duration: 280, easing: Easing.bezier(0.45, 0, 0.1, 1) };
const FADE = { duration: 200, easing: Easing.bezier(0.45, 0, 0.1, 1) };

/** The live over HLS, on the player its card or its own page already had running. */
function DuoVideo({ url, poster, muted, paused, focused, onSize }: {
  url: string; poster?: string; muted: boolean; paused: boolean; focused: boolean; onSize: (size: Size) => void;
}) {
  const player = useSharedLivePlayer(url, undefined, paused)!;
  const inCall = useCallInProgress();
  const mayPlay = focused && !paused && !inCall;
  const { recovery, phase } = usePlaybackRecovery(player, url, {
    component: "LiveDuo",
    live: true,
    livePaused: paused,
    allowed: () => focused && !visualActivity.isCallBusy() && canStartVideo(player),
  });
  const [firstFrame, setFirstFrame] = useState(false);
  const drawn = useFirstPicture(player, url, firstFrame);
  const [loading, setLoading] = useState(true);

  const wantMuted = useRef(muted);
  wantMuted.current = muted;
  useEffect(() => { try { player.muted = muted; } catch { /* Released with the room. */ } }, [player, muted]);
  useEffect(() => {
    if (!mayPlay) {
      try { if (sharedLivePlayerHolders(url) <= 1) player.pause(); } catch { /* Released with the room. */ }
      return;
    }
    recovery.start();
    // Leaving the room stops nothing here: the live's own page may have the
    // player already, and a player nobody holds is stopped by the pool.
    // The page it came from can still let go of it a beat after this one asked.
    const again = setTimeout(() => {
      try {
        player.muted = wantMuted.current;
        if (!player.playing) { player.play(); recovery.start(); }
      } catch { /* Released with the room. */ }
    }, 150);
    return () => { clearTimeout(again); recovery.stop(); };
  }, [player, recovery, mayPlay, url]);
  useEffect(() => {
    const measure = (size?: Size) => { if (size && isRealPicture(size)) onSize(size); };
    const subs = [
      player.addListener("statusChange", ({ status }) => {
        setLoading(status === "loading");
        if (status === "readyToPlay" && recovery.wanted) recovery.start();
      }),
      player.addListener("sourceLoad", ({ availableVideoTracks }) => measure(availableVideoTracks[0]?.size)),
      player.addListener("videoTrackChange", ({ videoTrack }) => measure(videoTrack?.size)),
    ];
    try {
      setLoading(player.status === "loading");
      measure(player.videoTrack?.size);
    } catch { /* Released with the room. */ }
    return () => subs.forEach((sub) => sub.remove());
  }, [player, recovery, onSize]);

  const waiting = usePlaybackWait(!paused && (!firstFrame || loading || phase === "retrying"), url, firstFrame ? player : undefined);
  return (
    <>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="contain"
        // Drawn like any other view, so two of them can move and fade.
        surfaceType="textureView"
        nativeControls={false}
        pointerEvents="none"
        allowsPictureInPicture={false}
        onFirstFrameRender={() => { setFirstFrame(true); recovery.progress(); }}
      />
      {poster ? <FirstFramePoster uri={poster} fit="contain" still up={!drawn} /> : null}
      {waiting ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}><LiveBufferRing /></View> : null}
    </>
  );
}

interface Props {
  stream: LiveStreamEntity;
  box: DuoBox;
  /** Where it comes from: the picture that was already on screen. */
  from?: DuoBox;
  /** Faded out: the other one has the screen, or this one is leaving. */
  hidden: boolean;
  heard: boolean;
  soundOn: boolean;
  solo: boolean;
  /** Its buttons are out of the way (full screen, nothing touched for a while). */
  quiet: boolean;
  focused: boolean;
  /** The buttons clear the notch when this live has the whole screen. */
  inset: { top: number; bottom: number; left: number; right: number };
  reactions: ReactionFlow;
  onPress: () => void;
  onSound: () => void;
  onSolo: () => void;
  onClose: () => void;
  onShape: (ratio: number) => void;
  onEnded: () => void;
}

function LiveDuoTile({ stream, box, from, hidden, heard, soundOn, solo, quiet, focused, inset, reactions, onPress, onSound, onSolo, onClose, onShape, onEnded }: Props) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const streamId = stream._id as string;
  const muted = !heard || !soundOn;
  const host = liveHost(stream);
  const name = usePersonName(stream.address, { displayName: host?.displayName, username: host?.username });
  const poster = useMemo(() => livePicture(stream), [stream]);

  /* The picture: WebRTC first on iPhone, unless the live already runs over HLS. */
  const url = useMemo(() => {
    const live = hlsUrlFor(stream);
    markBigEventLive(live, isBigEvent(stream));
    return live;
  }, [stream]);
  const ended = useLiveEnded(streamId);
  const [refreshingPlayback, setRefreshingPlayback] = useState(false);
  const paused = useLivePaused(streamId, stream.status, setRefreshingPlayback);
  const suspendPlayback = paused || refreshingPlayback;
  const [alreadyPlaying] = useState(() => isSharedLivePlayerPlaying(url));
  const whep = useWhepStream({
    enabled: Platform.OS === "ios" && !alreadyPlaying && !ended && !isBigEvent(stream),
    focused,
    stream: { playbackId: stream.playbackId, provider: stream.provider },
    muted,
    paused: suspendPlayback,
    standbyReady: () => isSharedLiveReady(url),
  });
  // A head start for the copy that takes over if WebRTC gives up.
  useSharedLivePlayer(!suspendPlayback && !ended && (whep.pending || (whep.stream && !whep.hasPicture)) ? url : null);
  // The room's handlers are new on every draw; the players must not restart for it.
  const room = useRef({ onShape, onEnded });
  room.current = { onShape, onEnded };
  const onSize = useCallback((size: Size) => {
    if (!isRealPicture(size)) return;
    rememberLiveShape(streamId, size.width / size.height);
    room.current.onShape(size.width / size.height);
  }, [streamId]);
  useEffect(() => { if (ended) room.current.onEnded(); }, [ended]);

  const [watching, setWatching] = useState(() => watchingNow(stream as { viewerCount?: unknown }) || null);
  useStreamPresence(streamId, focused, setWatching);

  /* Where it sits, and how it gets there. */
  const x = useSharedValue((from ?? box).x);
  const y = useSharedValue((from ?? box).y);
  const w = useSharedValue((from ?? box).w);
  const h = useSharedValue((from ?? box).h);
  const shown = useSharedValue(from ? 1 : 0);
  const chrome = useSharedValue(1);
  useEffect(() => {
    const move = { ...MOVE, duration: reduceMotion ? 0 : MOVE.duration };
    x.value = withTiming(box.x, move);
    y.value = withTiming(box.y, move);
    w.value = withTiming(box.w, move);
    h.value = withTiming(box.h, move);
  }, [box.x, box.y, box.w, box.h, reduceMotion, x, y, w, h]);
  useEffect(() => { shown.value = withTiming(hidden ? 0 : 1, { ...FADE, duration: reduceMotion ? 0 : FADE.duration }); }, [hidden, reduceMotion, shown]);
  useEffect(() => { chrome.value = withTiming(quiet ? 0 : 1, { ...FADE, duration: reduceMotion ? 0 : FADE.duration }); }, [quiet, reduceMotion, chrome]);
  const place = useAnimatedStyle(() => ({ left: x.value, top: y.value, width: w.value, height: h.value, opacity: shown.value }));
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chrome.value }));

  // Full screen, the edge buttons sit in the safe area whatever the picture leaves free.
  const pad = {
    top: solo ? Math.max(0, inset.top - box.y) : 0,
    bottom: solo ? Math.max(0, inset.bottom - box.y) : 0,
    left: solo ? Math.max(0, inset.left - box.x) : 0,
    right: solo ? Math.max(0, inset.right - box.x) : 0,
  };
  const narrow = box.w < 200;
  const slim = box.w < 130;

  return (
    <Animated.View testID="live-duo-tile" style={[styles.tile, from && styles.first, solo && styles.solo, place]} pointerEvents={hidden ? "none" : "auto"}
      accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}>
      {whep.stream ? (
        <LiveWebRtcView stream={whep.stream} objectFit="contain" onVideoSize={(size) => { whep.onPicture(size); onSize(size); }} />
      ) : whep.pending ? (
        <LiveLoadingPoster uri={poster} fit="contain" />
      ) : whep.suspended || !url || ended ? null : (
        <DuoVideo url={url} poster={poster} muted={muted} paused={suspendPlayback} focused={focused} onSize={onSize} />
      )}
      {paused && !ended ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.middle]}>
          <Text style={styles.pausedText}>{t("liveViewer.streamPaused")}</Text>
        </View>
      ) : null}
      <LiveVideoGifts streamId={streamId} creator={stream.address} inView={!hidden} watching={!hidden && focused} />
      <ReactionOverlay flow={reactions} bottom={44} maxHeight={Math.max(80, box.h - 52)} />

      <Pressable testID="live-duo-press" onPress={onPress} style={StyleSheet.absoluteFill} accessibilityRole="button"
        accessibilityState={{ selected: heard }} accessibilityLabel={t("liveDuo.listen", { name })} />
      <Animated.View pointerEvents={quiet ? "none" : "box-none"} style={[StyleSheet.absoluteFill, chromeStyle]}>
        <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.4)", "rgba(0,0,0,0)"]} style={styles.topShade} />
        <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]} style={styles.bottomShade} />
        <View pointerEvents="none" style={[styles.top, { top: 10 + pad.top, left: 10 + pad.left }]}>
          <View style={styles.live}>
            <LiveDot />
            <Text style={styles.liveText}>{t("live.liveBadge")}</Text>
          </View>
          {watching != null && !slim ? (
            <View style={styles.count}>
              <Icon name="Eye" size={13} color="#fff" />
              <Text style={styles.countText}>{formatCount(watching)}</Text>
            </View>
          ) : null}
        </View>
        {!solo ? (
          <Pressable onPress={onClose} style={[styles.key, styles.close]} accessibilityRole="button" accessibilityLabel={t("common.close")}>
            <MediaControlIcon name="X" size={19} />
          </Pressable>
        ) : null}
        <View pointerEvents="box-none" style={[styles.bottom, { bottom: pad.bottom, left: 10 + pad.left, right: pad.right }]}>
          {!narrow ? <View pointerEvents="none"><Avatar uri={getAvatarUrl(host?.avatarImageUrl) || undefined} size={22} name={name} /></View> : null}
          <View pointerEvents="none" style={styles.nameRow}>
            {slim ? null : <Text numberOfLines={1} style={styles.name}>{name}</Text>}
            {slim ? null : <NameBadge address={stream.address} user={host} size={12} lineHeight={17} />}
          </View>
          <Pressable testID="live-duo-solo" onPress={onSolo} style={styles.key} accessibilityRole="button"
            accessibilityLabel={t(solo ? "common.exitFullscreen" : "common.fullscreen")}>
            <MediaControlIcon name={solo ? "Minimize" : "Maximize"} size={18} />
          </Pressable>
          <Pressable testID="live-duo-sound" onPress={onSound} style={[styles.key, styles.last]} accessibilityRole="button" accessibilityLabel={t(muted ? "common.unmute" : "common.mute")}>
            <MediaControlIcon name={muted ? "VolumeX" : "Volume2"} size={18} />
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export default LiveDuoTile;

const SHADOW = { textShadowColor: "rgba(0,0,0,0.5)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 } as const;
const styles = StyleSheet.create({
  tile: { position: "absolute", overflow: "hidden", backgroundColor: "#0b0b0d" },
  /** The one that was already playing glides over the one that arrives. */
  first: { zIndex: 1 },
  solo: { zIndex: 2, backgroundColor: "#000" },
  video: { width: "100%", height: "100%" },
  middle: { alignItems: "center", justifyContent: "center" },
  pausedText: { color: "#fff", fontSize: 14, fontWeight: "600", ...SHADOW },
  topShade: { position: "absolute", top: 0, left: 0, right: 0, height: 56 },
  bottomShade: { position: "absolute", bottom: 0, left: 0, right: 0, height: 72 },
  top: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8 },
  live: { flexDirection: "row", alignItems: "center", gap: 5 },
  liveText: { color: "#fff", fontSize: 11, fontWeight: "700", ...SHADOW },
  count: { flexDirection: "row", alignItems: "center", gap: 4 },
  countText: { color: "#fff", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"], ...SHADOW },
  key: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  last: { marginLeft: -4 },
  close: { position: "absolute", top: 0, right: 0 },
  bottom: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 8 },
  nameRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  name: { flexShrink: 1, color: "#fff", fontSize: 13, lineHeight: 17, fontWeight: "600", ...SHADOW },
});
