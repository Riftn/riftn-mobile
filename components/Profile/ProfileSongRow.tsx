/**
 * The song under a profile's bio. Same as web's components/app/profile/ProfileSong.
 *
 * Tap to play the part the owner picked. When the owner switched on "Play
 * when people visit", it starts by itself for visitors (never the owner),
 * fading in, unless the visitor muted videos or something else is playing.
 * A visitor who stops a song that started by itself won't get any more that
 * start by themselves, until they play one on purpose. It stops when the
 * profile closes, the app goes to the background, or anything else plays.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, Animated, Easing, PanResponder, Text, TouchableOpacity, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { NavigationContext } from "@react-navigation/native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import Ionicons from "@expo/vector-icons/Ionicons";
import SmartImage from "../common/SmartImage";
import { useAppTheme } from "../../context/ThemeContext";
import { useKitColors } from "../page/PageKit";
import { KeepDark } from "../../libs/jsx/tone";
import { hasAudioFocus, releaseAudioFocus, requestAudioFocus } from "../../libs/audioFocus";
import { getAudioPostPlaybackState, pauseAudioPost } from "../../libs/audio-post-playback";
import { ProfileSongVisibleContext } from "../../libs/visualActivity";
import { getCachedMuted } from "../../libs/videoMutedState";
import { clock } from "../../libs/soundWindow";
import {
  profileSongAutoplayAllowed,
  readProfileSong,
  setProfileSongAutoplayAllowed,
  type ProfileSong as Song,
} from "../../libs/profileSong";

const FADE_IN_MS = 2000;
const FADE_OUT_S = 1.2;

function useSongInk() {
  const { isLight } = useAppTheme();
  const kit = useKitColors();
  // A pinned community's banner keeps the profile header dark in System
  // Light too (`dark-surface`), so the light ink would vanish on it.
  const onDark = useContext(KeepDark as React.Context<boolean>);
  return isLight && !onDark
    ? { ink: "hsla(240,8%,4%,1)", ink2: "hsla(240,8%,4%,0.62)", field: "hsla(0,0%,0%,0.05)", hairline: "hsla(0,0%,0%,0.08)", square: "hsla(0,0%,0%,0.06)", activeBg: "hsla(240,8%,7%,1)", activeInk: "hsla(0,0%,100%,1)" }
    : { ink: "#fff", ink2: "hsla(240, 5%, 65%, 1)", field: "hsla(240, 5%, 96%, 0.08)", hairline: "hsla(0, 0%, 100%, 0.10)", square: "hsla(240, 5%, 96%, 0.10)", activeBg: kit.activeBg, activeInk: kit.activeInk };
}

/**
 * The song's player, owned by this row.
 *
 * expo-audio's useAudioPlayer keeps its player in a memo and releases it in
 * an effect cleanup. Profile tabs keep the header mounted while hidden, which
 * runs that cleanup but keeps the memo, so on coming back the row read a
 * released player (useAudioPlayerStatus) and the whole profile tab crashed.
 * Here the player lives in state: made when the row shows, released when it
 * hides, and every read of it is guarded.
 */
function useSongPlayer(url: string, visible: boolean) {
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [status, setStatus] = useState<{ currentTime: number; didJustFinish: boolean }>({ currentTime: 0, didJustFinish: false });
  useEffect(() => {
    if (!visible) return;
    let p: AudioPlayer | null = null;
    let sub: { remove: () => void } | null = null;
    try {
      p = createAudioPlayer({ uri: url }, { updateInterval: 250 });
      sub = p.addListener("playbackStatusUpdate", (s) => {
        setStatus((prev) => (prev.currentTime === (s.currentTime || 0) && prev.didJustFinish === !!s.didJustFinish
          ? prev
          : { currentTime: s.currentTime || 0, didJustFinish: !!s.didJustFinish }));
      });
    } catch { p = null; }
    setPlayer(p);
    return () => {
      try { sub?.remove(); } catch { /* released */ }
      try { p?.pause(); } catch { /* released */ }
      try { p?.release(); } catch { /* released */ }
      setPlayer(null);
    };
  }, [url, visible]);
  return { player, status };
}

export default function ProfileSongRow({ customs, isOwn }: { customs?: Record<string, unknown> | null; isOwn?: boolean }) {
  const song = useMemo(() => readProfileSong(customs ?? null), [customs]);
  if (!song) return null;
  return <SongRow key={`${song.url}:${song.start}`} song={song} isOwn={!!isOwn} />;
}

/** Four bars that bounce while the song plays. */
function Bars({ color }: { color: string }) {
  const vals = useRef([0, 1, 2, 3].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    const loops = vals.map((v, i) => Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 380 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.25, duration: 380 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ])));
    const timers = loops.map((l, i) => setTimeout(() => l.start(), i * 110));
    return () => {
      // A start still waiting would begin an endless loop after the stop.
      timers.forEach(clearTimeout);
      loops.forEach((l) => l.stop());
    };
  }, [vals]);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: 14 }}>
      {vals.map((v, i) => (
        <Animated.View key={i} style={{ width: 3, height: 14, borderRadius: 2, backgroundColor: color, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [7, 0] }) }, { scaleY: v }] }} />
      ))}
    </View>
  );
}

export function SongRow({ song, isOwn, autoStart = true }: { song: Song; isOwn: boolean; /** Edit profile preview: never starts by itself. */ autoStart?: boolean }) {
  const { t } = useTranslation();
  const c = useSongInk();
  const navigation = useContext(NavigationContext);
  const visible = useContext(ProfileSongVisibleContext);
  const { player, status } = useSongPlayer(song.url, visible);
  const livePlayer = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const auto = useRef(false);
  const startedAt = useRef(0);
  const fade = useRef<ReturnType<typeof setInterval> | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  const stopFade = () => {
    if (fade.current) clearInterval(fade.current);
    fade.current = null;
  };

  // The focus holder's stop callback must be one stable function.
  const stopRef = useRef<() => void>(() => {});
  const onFocusLost = useCallback(() => stopRef.current(), []);

  const pause = useCallback((byPerson: boolean) => {
    stopFade();
    try { player?.pause(); if (player) player.volume = 1; } catch { /* released */ }
    if (byPerson && auto.current) setProfileSongAutoplayAllowed(false);
    auto.current = false;
    releaseAudioFocus(onFocusLost);
    setPlaying(false);
  }, [player, onFocusLost]);
  stopRef.current = () => pause(false);

  // Closing a sheet keeps its route focused. Invalidate delayed starts before
  // passive cleanup releases the native player, without hiding the song row.
  useLayoutEffect(() => {
    if (!visible || !player) return;
    livePlayer.current = player;
    return () => {
      livePlayer.current = null;
      stopRef.current();
    };
  }, [visible, player]);

  const start = useCallback((byItself: boolean, from?: number) => {
    if (!player || player !== livePlayer.current || (navigation && !navigation.isFocused()) || AppState.currentState !== "active") return;
    if (!byItself) {
      setProfileSongAutoplayAllowed(true);
      if (getAudioPostPlaybackState().isPlaying) pauseAudioPost();
    }
    requestAudioFocus(onFocusLost);
    startedAt.current = Date.now();
    auto.current = byItself;
    stopFade();
    try {
      const at = player.currentTime || 0;
      if (from != null) void player.seekTo(from);
      else if (at < song.start || at >= song.end - 0.25) void player.seekTo(song.start);
      player.volume = byItself ? 0 : 1;
      player.play();
      setPlaying(true);
    } catch {
      pause(false);
      return;
    }
    if (byItself) {
      const began = Date.now();
      fade.current = setInterval(() => {
        const k = Math.min(1, (Date.now() - began) / FADE_IN_MS);
        try { player.volume = k * k; } catch { /* released */ }
        if (k >= 1) stopFade();
      }, 80);
    }
  }, [player, song.start, song.end, onFocusLost, navigation, pause]);

  // The bar under the row: drag (or tap) anywhere inside the picked part.
  const [barWidth, setBarWidth] = useState(0);
  const [dragAt, setDragAt] = useState<number | null>(null);
  const scrub = useRef({ barWidth, playing, start, player, song });
  scrub.current = { barWidth, playing, start, player, song };
  const originX = useRef(0);
  const scrubMoved = useRef(false);
  const atFor = (x: number) => {
    const { barWidth: w, song: sg } = scrub.current;
    const k = w ? Math.max(0, Math.min(1, x / w)) : 0;
    return { k, at: sg.start + k * (sg.end - sg.start) };
  };
  const scrubber = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => !scrubMoved.current,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      progress.stopAnimation();
      originX.current = e.nativeEvent.locationX;
      scrubMoved.current = false;
      const { k, at } = atFor(e.nativeEvent.locationX);
      progress.setValue(k);
      setDragAt(at);
    },
    onPanResponderMove: (_, g) => {
      if (Math.abs(g.dx) > 4) scrubMoved.current = true;
      const { k, at } = atFor(originX.current + g.dx);
      progress.setValue(k);
      setDragAt(at);
    },
    onPanResponderRelease: (_, g) => {
      const { at } = atFor(originX.current + g.dx);
      setDragAt(null);
      const { playing: on, start: play, player: p } = scrub.current;
      startedAt.current = Date.now();
      if (on) { try { void p?.seekTo(at); } catch { /* released */ } }
      else play(false, at);
    },
    onPanResponderTerminate: () => setDragAt(null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [progress]);

  // Plays by itself for visitors, a moment after the profile opens.
  useEffect(() => {
    if (!visible || !player || !autoStart || isOwn || !song.autoplay) return;
    const timer = setTimeout(() => {
      if (!profileSongAutoplayAllowed() || getCachedMuted() || hasAudioFocus() || getAudioPostPlaybackState().isPlaying) return;
      start(true);
    }, 900);
    return () => clearTimeout(timer);
  }, [visible, player, autoStart, isOwn, song.autoplay, start]);

  // Stop on leaving the profile, the app going to the background, or unmount.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => { if (s !== "active") stopRef.current(); });
    const offBlur = navigation?.addListener?.("blur", () => stopRef.current());
    return () => {
      sub.remove();
      offBlur?.();
      stopFade();
      releaseAudioFocus(onFocusLost);
      try { player?.pause(); } catch { /* released */ }
    };
  }, [navigation, player, onFocusLost]);

  // Progress, soft ending and stop at the end of the part.
  useEffect(() => {
    if (!playing) return;
    // Right after a start or a seek the status can still hold the old position.
    if (Date.now() - startedAt.current < 600 || dragAt != null) return;
    const at = status.currentTime || 0;
    const k = Math.max(0, Math.min(1, (at - song.start) / (song.end - song.start)));
    Animated.timing(progress, { toValue: k, duration: 250, easing: Easing.linear, useNativeDriver: false }).start();
    const left = song.end - at;
    if (left < FADE_OUT_S && left > 0 && !fade.current) {
      try { if (player) player.volume = Math.max(0, left / FADE_OUT_S); } catch { /* released */ }
    }
    if (at >= song.end || status.didJustFinish) {
      pause(false);
      progress.setValue(0);
      try { void player?.seekTo(song.start); } catch { /* released */ }
    }
  }, [status.currentTime, status.didJustFinish, playing, song.start, song.end, player, pause, progress, dragAt]);

  const label = playing
    ? t("profileSong.pause", { defaultValue: "Pause {{title}}", title: song.title })
    : t("profileSong.play", { defaultValue: "Play {{title}}", title: song.title });

  const shownAt = dragAt ?? (playing ? Math.max(song.start, Math.min(song.end, status.currentTime || song.start)) : null);

  return (
    <View style={{ marginTop: 12, alignSelf: "stretch", borderRadius: 14, borderWidth: 1, borderColor: c.hairline, backgroundColor: c.field, overflow: "hidden" }}>
      <TouchableOpacity
        testID="profile-song"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: playing }}
        activeOpacity={0.85}
        onPress={() => (playing ? pause(true) : start(false))}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 2 }}
      >
        {song.artwork
          ? <SmartImage source={{ uri: song.artwork }} style={{ width: 38, height: 38, borderRadius: 9 }} contentFit="cover" />
          : <View style={{ width: 38, height: 38, borderRadius: 9, backgroundColor: c.square, alignItems: "center", justifyContent: "center" }}><Ionicons name="musical-notes" size={16} color={c.ink} /></View>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: c.ink, fontSize: 14, fontWeight: "600" }} numberOfLines={1}>{song.title}</Text>
          {!!song.artist && <Text style={{ color: c.ink2, fontSize: 12.5, marginTop: 1 }} numberOfLines={1}>{song.artist}</Text>}
        </View>
        {playing ? <Bars color={c.ink} /> : null}
        <View style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: playing ? c.activeBg : c.square }}>
          <Ionicons name={playing ? "pause" : "play"} size={15} color={playing ? c.activeInk : c.ink} />
        </View>
      </TouchableOpacity>
      {/* Drag or tap the bar to jump anywhere in the picked part. */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 10, height: 40 }}>
        <View
          testID="profile-song-bar"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("profileSong.seek", { defaultValue: "Song position" })}
          accessibilityValue={{ min: Math.floor(song.start), max: Math.ceil(song.end), now: Math.round(shownAt ?? song.start), text: clock(shownAt ?? song.start) }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => {
            const from = (shownAt ?? song.start) + (e.nativeEvent.actionName === "increment" ? 5 : -5);
            const at = Math.max(song.start, Math.min(song.end - 0.5, from));
            startedAt.current = Date.now();
            if (playing) { try { void player?.seekTo(at); } catch { /* released */ } } else start(false, at);
          }}
          onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)}
          style={{ flex: 1, height: 40, justifyContent: "center" }}
          {...scrubber.panHandlers}
        >
          <View pointerEvents="none" style={{ height: 3, borderRadius: 2, backgroundColor: c.hairline, overflow: "hidden" }}>
            <Animated.View style={{ height: 3, backgroundColor: c.ink, width: progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }} />
          </View>
          {barWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute", left: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: c.ink,
                transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, barWidth] }) }, { scale: dragAt != null ? 1.35 : playing ? 1 : 0.85 }],
              }}
            />
          ) : null}
        </View>
        <Text testID="profile-song-time" style={{ color: dragAt != null ? c.ink : c.ink2, fontSize: 11.5, fontWeight: dragAt != null ? "700" : "500", fontVariant: ["tabular-nums"], minWidth: 40, textAlign: "right" }}>
          {clock(shownAt ?? song.start)}
        </Text>
      </View>
    </View>
  );
}
