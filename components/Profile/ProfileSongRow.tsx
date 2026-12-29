/**
 * The song under a profile's bio. Same as web's components/app/profile/ProfileSong.
 *
 * Tap to play the part the owner picked. When the owner switched on "Play
 * when people visit", it starts by itself for visitors (never the owner),
 * fading in, unless the visitor muted videos or something else is playing.
 * A visitor who stops a song that started by itself won't get any more that
 * start by themselves, until they play one on purpose. It stops when the
 * profile closes, the app goes to the background, or anything else plays.
 *
 * Every profile tab draws its own copy of the header, song row included. The
 * song itself plays once, in ProfileSongProvider around the tabs, so changing
 * tab leaves it running and every copy shows the same play or pause.
 */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, Animated, Easing, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { NavigationContext } from "@react-navigation/native";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useAppTheme } from "../../context/ThemeContext";
import { useKitColors } from "../page/PageKit";
import { KeepDark } from "../../libs/jsx/tone";
import { hasAudioFocus, releaseAudioFocus, requestAudioFocus } from "../../libs/audioFocus";
import { getAudioPostPlaybackState, pauseAudioPost } from "../../libs/audio-post-playback";
import { ProfileSongVisibleContext } from "../../libs/visualActivity";
import { getCachedMuted } from "../../libs/videoMutedState";
import {
  profileSongAutoplayAllowed,
  readProfileSong,
  SELF_STARTED_LEVEL,
  SELF_STARTED_RISE_MS,
  selfStartedLevel,
  setProfileSongAutoplayAllowed,
  type ProfileSong as Song,
} from "../../libs/profileSong";
import Icon from "../ui/Icon";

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

type SongControls = { playing: boolean; toggle: () => void };

const SongHostContext = createContext<SongControls | null>(null);

/** Plays one profile's song above its tabs. Wrap the whole tabbed page in it. */
export function ProfileSongProvider({ customs, isOwn, children }: { customs?: Record<string, unknown> | null; isOwn?: boolean; children: React.ReactNode }) {
  const song = useMemo(() => readProfileSong(customs ?? null), [customs]);
  const [playing, setPlaying] = useState(false);
  const toggleRef = useRef<() => void>(() => {});
  const controls = useMemo(() => ({ playing, toggle: () => toggleRef.current() }), [playing]);
  return (
    <SongHostContext.Provider value={controls}>
      {children}
      {song ? <SongHost key={`${song.url}:${song.start}`} song={song} isOwn={!!isOwn} toggleRef={toggleRef} onPlaying={setPlaying} /> : null}
    </SongHostContext.Provider>
  );
}

function SongHost({ song, isOwn, toggleRef, onPlaying }: { song: Song; isOwn: boolean; toggleRef: React.MutableRefObject<() => void>; onPlaying: (playing: boolean) => void }) {
  const { playing, toggle } = useSong(song, isOwn, true);
  useLayoutEffect(() => { toggleRef.current = toggle; });
  useEffect(() => {
    onPlaying(playing);
    return () => onPlaying(false);
  }, [playing, onPlaying]);
  return null;
}

export default function ProfileSongRow({ customs, isOwn }: { customs?: Record<string, unknown> | null; isOwn?: boolean }) {
  const song = useMemo(() => readProfileSong(customs ?? null), [customs]);
  const host = useContext(SongHostContext);
  if (!song) return null;
  if (host) return <SongView song={song} playing={host.playing} onPress={host.toggle} />;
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
  const { playing, toggle } = useSong(song, isOwn, autoStart);
  return <SongView song={song} playing={playing} onPress={toggle} />;
}

function useSong(song: Song, isOwn: boolean, autoStart: boolean): SongControls {
  const navigation = useContext(NavigationContext);
  const visible = useContext(ProfileSongVisibleContext);
  const { player, status } = useSongPlayer(song.url, visible);
  const livePlayer = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const auto = useRef(false);
  const startedAt = useRef(0);
  const fade = useRef<ReturnType<typeof setInterval> | null>(null);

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
      player.volume = byItself ? selfStartedLevel(0) : 1;
      player.play();
      setPlaying(true);
    } catch {
      pause(false);
      return;
    }
    if (byItself) {
      const began = Date.now();
      fade.current = setInterval(() => {
        const ms = Date.now() - began;
        try { player.volume = selfStartedLevel(ms); } catch { /* released */ }
        if (ms >= SELF_STARTED_RISE_MS) stopFade();
      }, 80);
    }
  }, [player, song.start, song.end, onFocusLost, navigation, pause]);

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

  // Soft ending and stop at the end of the part.
  useEffect(() => {
    if (!playing) return;
    // Right after a start or a seek the status can still hold the old position.
    if (Date.now() - startedAt.current < 600) return;
    const at = status.currentTime || 0;
    const left = song.end - at;
    if (left < FADE_OUT_S && left > 0 && !fade.current) {
      try { if (player) player.volume = Math.max(0, left / FADE_OUT_S) * (auto.current ? SELF_STARTED_LEVEL : 1); } catch { /* released */ }
    }
    if (at >= song.end || status.didJustFinish) {
      pause(false);
      try { void player?.seekTo(song.start); } catch { /* released */ }
    }
  }, [status.currentTime, status.didJustFinish, playing, song.start, song.end, player, pause]);

  return { playing, toggle: () => (playing ? pause(true) : start(false)) };
}

function SongView({ song, playing, onPress }: { song: Song; playing: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const c = useSongInk();
  const label = playing
    ? t("profileSong.pause", { defaultValue: "Pause {{title}}", title: song.title })
    : t("profileSong.play", { defaultValue: "Play {{title}}", title: song.title });

  return (
    // Same size playing or not (poster ask): the name, the bars while it
    // plays, and one button that turns from play into pause. No time bar.
    <View style={{ marginTop: 10, alignSelf: "flex-start", maxWidth: "100%", borderRadius: 12, borderWidth: 1, borderColor: c.hairline, backgroundColor: c.field, overflow: "hidden" }}>
      <TouchableOpacity
        testID="profile-song"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: playing }}
        activeOpacity={0.85}
        onPress={onPress}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 6, paddingVertical: 6 }}
      >
        {/* Compact at rest: just the name and a small play button. */}
        <Icon name="Music" size={13} color={c.ink2} />
        {/* A long name ends in "…" before the play button. */}
        <Text style={{ flexShrink: 1, minWidth: 0, color: c.ink, fontSize: 13.5, fontWeight: "600" }} numberOfLines={1} ellipsizeMode="tail">{song.title}</Text>
        {playing ? <Bars color={c.ink} /> : null}
        <View style={{ width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: playing ? c.activeBg : c.square }}>
          <Icon name={playing ? "Pause" : "Play"} size={12} color={playing ? c.activeInk : c.ink} fill={playing ? c.activeInk : c.ink} />
        </View>
      </TouchableOpacity>
    </View>
  );
}
