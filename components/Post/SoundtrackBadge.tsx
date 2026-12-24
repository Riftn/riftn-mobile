import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TouchableOpacity, View, Text, StyleSheet, ActivityIndicator, AppState, Animated, Easing, Platform, Linking, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { AccessibilityInfo } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import IosGlassPill from "../ui/IosGlassPill";
import { isLightToneOn } from "../../libs/jsx/tone";
import { useIsFocused } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { createAudioPlayer } from "expo-audio";
import { usePostAudioSession } from "../../hooks/usePostAudioSession";
import { postMediaIsTransferring } from "../../libs/post-media-session";
import Ionicons from "@expo/vector-icons/Ionicons";
import { requestAudioFocus, releaseAudioFocus } from "../../libs/audioFocus";
import { configureForDuckedPlayback } from "../../libs/audioSession";
import { clock, playableSoundUrl, soundCredit, soundPart, soundWindow, soundWindowCorrection } from "../../libs/soundWindow";
import { directStreamUrl, forgetDirectStream, resolveStreamUrl } from "../../libs/streamDirect";

interface Props {
  title: string;
  creator: string;
  url: string;
  isVisible?: boolean;
  /** Overlay stays inside the photo in every playback state. */
  variant?: "overlay" | "inline";
  isLight?: boolean;
  onPlayingChange?: (playing: boolean) => void;
  /** A video's song plays with the video itself: the badge only credits it. */
  withVideo?: boolean;
  /** Sits on the page, not on a photo: the name takes the page's ink on light themes. */
  onPage?: boolean;
}

const SoundtrackBadge: React.FC<Props> = ({ title, creator, url, isVisible = true, variant = "inline", isLight = false, onPlayingChange, withVideo = false, onPage = false }) => {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const { session, ownsPlayer, active: ownsAudio } = usePostAudioSession(url);
  const [, refresh] = useState(0);
  const player = session.value;
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const wanted = useRef(false);
  const confirmed = useRef(false);
  const generation = useRef(0);
  const loadedUrl = useRef<string | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = useRef(false);
  active.current = isVisible && focused;

  const clearLoadingTimeout = useCallback(() => {
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = null;
  }, []);

  const pause = useCallback(() => {
    if (!ownsPlayer() || postMediaIsTransferring(session)) return;
    wanted.current = false;
    confirmed.current = false;
    generation.current++;
    clearLoadingTimeout();
    try { session.value?.pause(); } catch { /* Player may already be released. */ }
    setPlaying(false);
    setLoading(false);
    releaseAudioFocus(pause);
  }, [session, ownsPlayer, clearLoadingTimeout]);

  useLayoutEffect(() => {
    if (!ownsAudio) {
      wanted.current = false;
      confirmed.current = false;
      generation.current++;
      clearLoadingTimeout();
      return;
    }
    if (!player || wanted.current) return;
    wanted.current = player.playing;
    confirmed.current = player.playing;
    loadedUrl.current = url;
    setPlaying(player.playing);
    setLoading(false);
    if (player.playing) requestAudioFocus(pause);
  }, [ownsAudio, player, url, pause, clearLoadingTimeout]);

  const fail = useCallback(() => {
    pause();
    loadedUrl.current = null;
    forgetDirectStream(url);
    setError(true);
  }, [pause, url]);

  useEffect(() => {
    if (!player || !ownsAudio) return;
    player.loop = true;
    const subscription = player.addListener("playbackStatusUpdate", (status) => {
      if (!ownsPlayer()) return;
      if (!wanted.current) return;
      if (status.playbackState === "error" || status.playbackState === "failed") { fail(); return; }
      // A post can use one part of the song: start there and loop it.
      if (status.isLoaded) {
        const jump = soundWindowCorrection(url, status.currentTime ?? 0);
        if (jump != null) { void player.seekTo(jump).catch(() => {}); }
      }
      const buffering = !status.isLoaded || status.isBuffering;
      if (confirmed.current && !status.playing && !buffering) { pause(); return; }
      if (status.playing && !buffering) confirmed.current = true;
      setLoading(buffering || !confirmed.current);
      setPlaying(status.playing && !buffering);
      if (status.playing && !buffering) clearLoadingTimeout();
      else if (buffering && !timeout.current) timeout.current = setTimeout(fail, 15000);
    });
    return () => { subscription.remove(); clearLoadingTimeout(); releaseAudioFocus(pause); };
  }, [player, ownsAudio, ownsPlayer, pause, fail, clearLoadingTimeout, url]);

  useEffect(() => { setError(false); }, [url]);

  useEffect(() => { if (!isVisible || !focused) pause(); }, [isVisible, focused, pause]);

  // Warm up the post on screen: after a short look (not a fling past), load
  // the song from its direct link and park it at the start of its part, so a
  // tap plays at once instead of walking redirects and seeking first. The
  // player stays paused and silent; it is let go when the post leaves.
  const warmed = useRef(false);
  useEffect(() => {
    if (withVideo || !isVisible || !focused || !url) return;
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    const timer = setTimeout(() => {
      void resolveStreamUrl(url).then((direct) => {
        if (cancelled || session.value || wanted.current || !ownsPlayer() || AppState.currentState !== "active") return;
        let audio: ReturnType<typeof createAudioPlayer>;
        try { audio = createAudioPlayer({ uri: playableSoundUrl(direct) }); } catch { return; }
        audio.loop = true;
        session.value = audio;
        loadedUrl.current = url;
        warmed.current = true;
        const start = soundWindow(url)?.start ?? 0;
        if (start > 0) {
          subscription = audio.addListener("playbackStatusUpdate", (status) => {
            if (!status.isLoaded) return;
            subscription?.remove();
            subscription = null;
            if (!wanted.current && (status.currentTime ?? 0) < start - 0.75) void audio.seekTo(start).catch(() => {});
          });
        }
        refresh(version => version + 1);
      });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      subscription?.remove();
      // Never played: let the warm player go with the post.
      const audio = session.value;
      if (warmed.current && audio && !wanted.current && ownsPlayer()) {
        warmed.current = false;
        try { audio.remove(); } catch { /* already gone */ }
        session.value = null;
        loadedUrl.current = null;
        refresh(version => version + 1);
      }
    };
  }, [withVideo, isVisible, focused, url, session, ownsPlayer]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => { if (state !== "active") pause(); });
    return () => subscription.remove();
  }, [pause]);

  // The clock and the bar run over the post's part of the song, not all of it.
  const [time, setTime] = useState({ current: 0, duration: 0 });
  const readTime = useCallback(() => {
    const audio = session.value;
    const { start, length: duration } = soundPart(url, audio?.duration ?? 0);
    const current = duration ? Math.min(duration, Math.max(0, audio!.currentTime - start)) : 0;
    setTime(prev => prev.current === current && prev.duration === duration ? prev : { current, duration });
  }, [session, url]);
  useEffect(() => {
    if (!(playing || loading) || variant !== "overlay") return;
    readTime();
    const id = setInterval(readTime, 250);
    return () => clearInterval(id);
  }, [playing, loading, variant, readTime]);
  const seek = useCallback((seconds: number) => {
    const audio = session.value;
    if (!audio || !time.duration || !ownsPlayer()) return;
    const to = Math.min(time.duration - 0.25, Math.max(0, seconds));
    setTime(prev => ({ ...prev, current: to }));
    void audio.seekTo(soundPart(url, audio.duration).start + to).catch(() => {});
  }, [session, time.duration, ownsPlayer, url]);

  const toggle = useCallback(async () => {
    if (wanted.current) { pause(); return; }
    if (!ownsPlayer() || !active.current || AppState.currentState !== "active") return;
    const attempt = ++generation.current;
    wanted.current = true;
    setLoading(true);
    setError(false);
    // Claim before awaiting setup, so another tap can cancel this request.
    requestAudioFocus(pause);
    timeout.current = setTimeout(fail, 15000);
    try {
      await configureForDuckedPlayback();
      if (!ownsPlayer() || generation.current !== attempt || !wanted.current || !active.current) return;
      let audio = session.value;
      if (!audio) {
        audio = createAudioPlayer({ uri: playableSoundUrl(directStreamUrl(url) ?? url) });
        session.value = audio;
        loadedUrl.current = url;
        refresh(version => version + 1);
      }
      if (loadedUrl.current !== url) {
        audio.replace({ uri: playableSoundUrl(directStreamUrl(url) ?? url) });
        loadedUrl.current = url;
      }
      audio.loop = true;
      warmed.current = false;
      audio.play();
    } catch {
      if (generation.current === attempt) fail();
    }
  }, [url, session, ownsPlayer, pause, fail]);

  useEffect(() => { onPlayingChange?.(playing); }, [playing, onPlayingChange]);
  useEffect(() => () => onPlayingChange?.(false), [onPlayingChange]);

  const action = error ? t("common.retry") : loading ? t("common.cancel") : playing ? t("audioPost.pause") : t("audioPost.play");
  const name = title || t("feed.music");
  const label = `${action}: ${name}${creator ? ` — ${creator}` : ""}`;
  const onPress = (event: { stopPropagation?: () => void }) => { event.stopPropagation?.(); void toggle(); };
  const [details, setDetails] = useState(false);
  useEffect(() => {
    if (variant !== "overlay") return;
    setDetails(playing || loading);
    const timer = setTimeout(() => setDetails(false), 2800);
    return () => clearTimeout(timer);
  }, [variant, playing, loading, url]);
  // Songs from outside libraries credit the artist, the licence and the song's page.
  const credit = soundCredit(url);
  // The artist and licence are credited; the library the song came from is not named on posts.
  const outside = !!credit && credit.source !== "riftn";
  const creditLine = outside ? [creator ? `© ${creator}` : "", credit?.license].filter(Boolean).join(" · ") : "";
  const openCredit = () => { if (credit?.page) void Linking.openURL(credit.page).catch(() => {}); };

  if (withVideo) {
    // A second player here would fight the video for the speaker.
    return (
      <TouchableOpacity
        onPress={credit?.page ? (event) => { event.stopPropagation?.(); openCredit(); } : undefined}
        disabled={!credit?.page}
        activeOpacity={0.75}
        accessibilityRole={credit?.page ? "link" : "text"}
        accessibilityLabel={`${name}${creator ? ` — ${creator}` : ""}`}
        style={styles.capsule}
      >
        <GlassFill radius={18} />
        <Ionicons name="musical-note" size={14} color="#fff" />
        <Text style={styles.capsuleTitle} numberOfLines={1}>{name}{creator ? ` · ${creator}` : ""}</Text>
      </TouchableOpacity>
    );
  }

  if (variant === "overlay") {
    const ink = isLight ? "#0b0b0f" : "#fff";
    const soft = isLight ? "#41414B" : "#D0D0D8";
    return (
      <View pointerEvents="box-none" style={styles.corner}>
        {details && <View className="dark-surface"
          style={[styles.barMeta, isLight ? styles.barLight : styles.barDark]}
          onStartShouldSetResponder={() => true}
          onResponderRelease={(event) => event.stopPropagation?.()}>
          <Text style={[styles.barTitle, { color: ink }]} numberOfLines={1}>{name}</Text>
          {creditLine ? (
            <Text onPress={credit?.page ? openCredit : undefined} style={[styles.barSub, { color: soft }]} numberOfLines={1} accessibilityRole={credit?.page ? "link" : "text"}>{creditLine}</Text>
          ) : !!creator && <Text style={[styles.barSub, { color: soft }]} numberOfLines={1}>{creator}</Text>}
          <View style={styles.barTimeRow}>
            <Text style={[styles.barTime, { color: soft }]}>{clock(time.current)}</Text>
            <ScrubBar current={time.current} duration={time.duration} onSeek={seek} isLight={isLight} label={t("spotify.seek")} />
            <Text style={[styles.barTime, styles.barTimeEnd, { color: soft }]}>{time.duration ? clock(time.duration) : "–:––"}</Text>
          </View>
        </View>}
        <TouchableOpacity onPress={onPress} onLongPress={() => setDetails(value => !value)}
          activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ busy: loading }} style={styles.hit}>
          {loading || error ? (
            <View style={styles.face}>{loading ? <ActivityIndicator size="small" color="#fff" /> :
              <Ionicons name="refresh" size={18} color="#fff" />}</View>
          ) : (
            <PhotoBars playing={playing} fraction={time.duration ? time.current / time.duration : 0} />
          )}
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.capsule}
    >
      <GlassFill radius={18} />
      {playing ? <SoundEq /> : error ? <Ionicons name="refresh" size={14} color="#fff" />
        : loading ? <ActivityIndicator size="small" color="#fff" />
        : <Ionicons name="musical-note" size={14} color="#fff" />}
      <Text style={[styles.capsuleTitle, onPage && isLightToneOn() && styles.capsuleTitleOnPage]} numberOfLines={1}>{name}</Text>
      {playing ? <Ionicons name="pause" size={13} color="#fff" /> : !error && !loading ? <Ionicons name="play" size={13} color="#fff" /> : null}
    </TouchableOpacity>
  );
};

/**
 * Liquid glass on iPhone. Android cannot blur a playing video behind a view,
 * so it builds web's glass (`.dh-sound-glass`) from its parts: a smoked
 * tint, a light sheen across the top, and a rim that is brighter on top.
 */
function GlassFill({ radius }: { radius: number }) {
  if (Platform.OS === "ios") return <IosGlassPill tint="rgba(0,0,0,0.18)" borderRadius={radius} />;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(14,14,18,0.46)" }]} />
      <LinearGradient
        colors={["rgba(255,255,255,0.24)", "rgba(255,255,255,0.07)", "rgba(255,255,255,0)"]}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", borderTopColor: "rgba(255,255,255,0.45)" }]} />
    </View>
  );
}

/**
 * The song chip in the corner of a video, as on web: a small smoked glass
 * tile with 8pt corners, "♪ Song — Artist". Tapping it starts a new post
 * with the same song.
 */
export function SoundtrackChip({ title, creator, onPress, style }: {
  title: string;
  creator?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const name = title || t("feed.music");
  return (
    <TouchableOpacity
      onPress={onPress ? (event) => { event.stopPropagation?.(); onPress(); } : undefined}
      disabled={!onPress}
      activeOpacity={0.75}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${t("copy.0418db35eb35", { defaultValue: "Use this sound" })}: ${name}`}
      style={[styles.chip, style]}
    >
      <ChipGlass />
      <Ionicons name="musical-note" size={12} color="#fff" />
      <Text style={styles.chipText} numberOfLines={1}>{name}{creator ? ` — ${creator}` : ""}</Text>
    </TouchableOpacity>
  );
}

/** Web's `bg-black/40 backdrop-blur border-white/10`. Android draws the frost without a blur. */
function ChipGlass() {
  if (Platform.OS === "ios") return <IosGlassPill tint="rgba(0,0,0,0.28)" borderRadius={8} />;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 8, overflow: "hidden" }]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,10,14,0.5)" }]} />
      <LinearGradient
        colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0.04)", "rgba(255,255,255,0)"]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[StyleSheet.absoluteFill, { borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderTopColor: "rgba(255,255,255,0.28)" }]} />
    </View>
  );
}

const BEAT_MS = 508; // 118 BPM

/** One looping beat drives every bar; each bar maps it to its own range and
 *  half of them run against it, so the wave ripples instead of pumping. */
function useBeat(playing: boolean, period = BEAT_MS) {
  const beat = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!playing) { beat.stopAnimation(); beat.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(beat, { toValue: 1, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(beat, { toValue: 0, duration: period, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [playing, beat, period]);
  return beat;
}

/**
 * The song's seek bar, over the part the post plays. It holds its own touch, so a drag
 * along it neither scrolls the feed nor opens the post; the song jumps where
 * the finger lifts.
 */
function ScrubBar({ current, duration, onSeek, isLight, label }: {
  current: number;
  duration: number;
  onSeek: (seconds: number) => void;
  isLight: boolean;
  label: string;
}) {
  const track = useRef<View>(null);
  const box = useRef({ x: 0, width: 0 });
  const [drag, setDrag] = useState<number | null>(null);
  const measure = () => track.current?.measureInWindow((x, _y, width) => { box.current = { x, width }; });
  const fractionAt = (event: GestureResponderEvent) => {
    const { x, width } = box.current;
    return width > 0 ? Math.min(1, Math.max(0, (event.nativeEvent.pageX - x) / width)) : 0;
  };
  const progress = drag ?? (duration ? current / duration : 0);
  const fill = isLight ? "#0b0b0f" : "#fff";
  return (
    <View
      ref={track}
      onLayout={measure}
      style={styles.scrub}
      hitSlop={{ top: 12, bottom: 12 }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(current), text: `${clock(current)} / ${clock(duration)}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => { if (duration) onSeek(current + (event.nativeEvent.actionName === "increment" ? 5 : -5)); }}
      onStartShouldSetResponder={() => duration > 0}
      onMoveShouldSetResponder={() => duration > 0}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event) => { measure(); setDrag(fractionAt(event)); }}
      onResponderMove={(event) => setDrag(fractionAt(event))}
      onResponderRelease={(event) => { const f = fractionAt(event); setDrag(null); onSeek(f * duration); }}
      onResponderTerminate={() => setDrag(null)}
    >
      <View style={[styles.scrubTrack, { backgroundColor: isLight ? "#858590" : "#85858F" }]}>
        <View style={[styles.scrubFill, { width: `${progress * 100}%`, backgroundColor: fill }]} />
      </View>
      <View style={[styles.scrubThumb, { left: `${progress * 100}%`, backgroundColor: fill, opacity: drag === null ? 0 : 1 }]} />
    </View>
  );
}

export function PhotoBars({ playing, fraction = 0, accent, progress }: {
  playing: boolean;
  fraction?: number;
  accent?: string;
  progress?: Animated.Value;
}) {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!playing || !AccessibilityInfo?.isReduceMotionEnabled) return;
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduced(value); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => { mounted = false; subscription.remove(); };
  }, [playing]);
  const beat = useBeat(playing && !reduced, 330);
  const lengths = useMemo(() => [8, 16, 22, 12, 17].map((height, i) =>
    beat.interpolate({ inputRange: [0, 0.5, 1], outputRange: [height / 22, i % 2 ? 0.38 : 0.8, (24 - height) / 22] })), [beat]);
  const perimeter = 42 * Math.PI;
  return (
    <View testID="photo-live-bars" pointerEvents="none"
      style={[styles.face, accent ? { backgroundColor: accent, borderRadius: 13, paddingBottom: 3 } : null]}>
      {lengths.map((scaleY, i) => <Animated.View key={i}
        style={{ width: 3, height: 22, borderRadius: 2, backgroundColor: accent ? "#111" : "#fff", transform: [{ scaleY }] }} />)}
      {progress ? (
        <View style={{ position: "absolute", bottom: 4, width: 22, height: 2, overflow: "hidden", backgroundColor: "#0003" }}>
          <Animated.View style={{ width: 22, height: 2, backgroundColor: "#111",
            transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-22, 0], extrapolate: "clamp" }) }] }} />
        </View>
      ) : (
        <View style={{ position: "absolute", top: -2, left: -2 }}>
          <Svg width={44} height={44}>
            <Circle cx={22} cy={22} r={21} fill="none" stroke="#ffffff55" strokeWidth={2} />
            <Circle cx={22} cy={22} r={21} fill="none" stroke="#ffb28e" strokeWidth={2}
              strokeDasharray={[perimeter, perimeter]} strokeDashoffset={perimeter * (1 - Math.min(1, Math.max(0, fraction)))}
              rotation={-90} origin="22,22" />
          </Svg>
        </View>
      )}
      {(!playing || reduced) && <View style={styles.indicator}>
        <Ionicons name={playing ? "pause" : "play"} color="#111" size={10} />
      </View>}
    </View>
  );
}

const EQ_RANGES: [number, number][] = [[0.25, 1], [1, 0.3], [0.4, 0.9], [0.9, 0.2]];

// Memoised, with the four scale nodes built once: the player bar redraws four
// times a second for its clock, and each redraw used to make and attach four
// new animated nodes here.
const SoundEq = React.memo(function SoundEq({ playing = true, color = "#fff" }: { playing?: boolean; color?: string }) {
  const beat = useBeat(playing, 300);
  const scales = useMemo(
    () => EQ_RANGES.map((range) => beat.interpolate({ inputRange: [0, 1], outputRange: range })),
    [beat],
  );
  return (
    <View style={styles.eq}>
      {scales.map((scaleY, i) => (
        <Animated.View key={i} style={[styles.eqBar, { backgroundColor: color, transform: [{ scaleY }] }]} />
      ))}
    </View>
  );
});

/** The photo under a playing soundtrack drifts and zooms slowly, like a film shot. */
export function SoundDrift({ playing, children }: { playing: boolean; children: React.ReactNode }) {
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!playing) {
      Animated.timing(drift, { toValue: 0, duration: 600, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: 16000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(drift, { toValue: 0, duration: 16000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [playing, drift]);
  // Built once: the feed card around the photo re-renders often, and new
  // interpolation nodes each time meant re-attaching them natively.
  const style = useMemo(() => ({
    transform: [
      { scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
      { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) },
    ],
  }), [drift]);
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  capsule: { flexDirection: "row", alignItems: "center", gap: 8, height: 36, paddingHorizontal: 12, borderRadius: 18, alignSelf: "flex-start", maxWidth: 240, ...(Platform.OS === "ios" ? { overflow: "hidden" as const } : { boxShadow: "0px 6px 18px rgba(0,0,0,0.22)" }) },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, maxWidth: "60%", alignSelf: "flex-start" },
  chipText: { color: "#fff", fontSize: 10, flexShrink: 1 },
  capsuleTitle: { color: "#fff", fontSize: 12, fontWeight: "600", flexShrink: 1, textShadowColor: "rgba(0,0,0,0.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  // Shadowed white text is left alone on light themes, so the ink is set here.
  capsuleTitleOnPage: { color: "hsla(240,15%,5%,1)", textShadowRadius: 0 },
  corner: { position: "absolute", bottom: 6, right: 6, left: 6, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
  hit: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  face: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(16,16,19,0.76)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
  indicator: { position: "absolute", bottom: -3, right: -3, backgroundColor: "#fff", width: 15, height: 15, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  barDark: { backgroundColor: "#202026", borderColor: "#52525B" },
  barLight: { backgroundColor: "#F0F0F4", borderColor: "#B4B4BE" },
  barMeta: { flex: 1, minWidth: 0, maxWidth: 260, padding: 8, borderRadius: 10 },
  barTitle: { fontSize: 14, fontWeight: "600" },
  barSub: { fontSize: 12, marginTop: 1 },
  barTimeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  barTime: { width: 36, fontSize: 11, fontVariant: ["tabular-nums"] },
  barTimeEnd: { textAlign: "right" },
  scrub: { flex: 1, height: 20, justifyContent: "center" },
  scrubTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  scrubFill: { height: 4, borderRadius: 2 },
  scrubThumb: { position: "absolute", top: 4, width: 12, height: 12, borderRadius: 6, marginLeft: -6 },
  eq: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12 },
  eqBar: { width: 2.5, height: "100%", borderRadius: 2, backgroundColor: "#fff" },
});

export default React.memo(SoundtrackBadge);
