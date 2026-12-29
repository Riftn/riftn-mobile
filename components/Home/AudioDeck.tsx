/**
 * AudioDeck: the Music page's player on the Immersive theme
 * =========================================================
 * Port of web's deck (`audio-deck.css`): a full-width turntable standing on
 * the page, then the song's place, name and artist, its waveform, and one row
 * of square keys with Play in the middle. AudioPostPlayer owns the sound and
 * every control here only calls back into it.
 *
 * @module components/Home/AudioDeck
 */

import React, { memo, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Slider from "@react-native-community/slider";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import Icon, { type IconName } from "../ui/Icon";
import { generateBars } from "./AudioVisualizers";

/** What the Music page hands down to the deck. */
export interface AudioDeckControls {
  /** The song's place in the chart, above its name. */
  kicker?: string;
  /** Under the name: the artist and the plays. */
  meta?: React.ReactNode;
  onPrevious?: () => void;
  onNext?: () => void;
  /** Goes up by one for every tap on the song's row, which presses Play. */
  presses?: number;
  onPlayingChange?: (playing: boolean) => void;
  /** Filled in by the post card, which owns the vote. */
  liked?: boolean;
  onLike?: () => void;
}

const DARK = { ink: "#ffffff", soft: "rgba(255,255,255,.72)", quiet: "rgba(255,255,255,.08)", line: "rgba(255,255,255,.12)", key: "#ffffff", keyInk: "#0b0b0d" };
const LIGHT = { ink: "#111114", soft: "rgba(11,11,13,.76)", quiet: "rgba(17,17,20,.06)", line: "rgba(17,17,20,.12)", key: "#111114", keyInk: "#ffffff" };
type Tone = typeof DARK;

const BARS = 64;
const WAVE_HEIGHT = 44;

/** The song's shape on a middle line; the played part in full ink. */
export const DeckWave = memo(({ seed, position, ink, bars: count = BARS, height = WAVE_HEIGHT }: { seed: string; position: SharedValue<number>; ink: string; bars?: number; height?: number }) => {
  const [width, setWidth] = useState(0);
  const bars = useMemo(() => {
    const peaks = generateBars(seed, count);
    const shaped = peaks.map((peak, i) => peak * (0.1 + 0.9 * Math.pow(Math.sin((Math.PI * i) / (count - 1)), 0.8)));
    const low = Math.min(...shaped);
    const span = Math.max(0.01, Math.max(...shaped) - low);
    return shaped.map((v) => 0.14 + (0.86 * (v - low)) / span);
  }, [seed, count]);
  const played = useAnimatedStyle(() => ({ width: Math.max(0, Math.min(1, position.value)) * width }));
  const slot = width / count;
  const row = (opacity: number) => (
    <View style={{ width, height, flexDirection: "row", alignItems: "center", opacity }}>
      {bars.map((bar, i) => (
        <View key={i} style={{ width: slot, alignItems: "flex-start" }}>
          <View style={{ width: Math.max(2, slot * 0.55), height: Math.max(3, bar * height), borderRadius: 2, backgroundColor: ink }} />
        </View>
      ))}
    </View>
  );
  return (
    <View pointerEvents="none" style={{ height }} onLayout={(e) => { const next = e.nativeEvent.layout.width; if (next > 0) setWidth(next); }}>
      {width > 0 && (
        <>
          {row(0.36)}
          <Animated.View style={[styles.played, { height }, played]}>{row(1)}</Animated.View>
        </>
      )}
    </View>
  );
});
DeckWave.displayName = "DeckWave";

/** A square key. Its fill is a child: a fill on the pressable gets repainted as theme glass. */
const DeckKey: React.FC<{ icon: IconName; label: string; tone: Tone; onPress?: () => void; on?: boolean; bare?: boolean; filled?: boolean; expanded?: boolean }> = ({
  icon, label, tone, onPress, on = false, bare = false, filled = false, expanded,
}) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: on, disabled: !onPress, expanded }}
    style={({ pressed }) => [styles.key, { opacity: !onPress ? 0.45 : pressed ? 0.7 : 1 }]}
  >
    {(!bare || on) && <View pointerEvents="none" style={[styles.face, { backgroundColor: tone.quiet, borderColor: tone.line }]} />}
    <View pointerEvents="none"><Icon name={icon} size={bare ? 19 : 20} color={tone.ink} strokeWidth={2} fill={filled ? tone.ink : undefined} /></View>
  </Pressable>
);

const AudioDeckView: React.FC<{
  controls: AudioDeckControls;
  title: string;
  seed: string;
  position: SharedValue<number>;
  light: boolean;
  playing: boolean;
  loading: boolean;
  time: string;
  length: string;
  renderArt: (height: number) => React.ReactNode;
  lyrics: React.ReactNode;
  lyricsOn: boolean;
  onLyrics: () => void;
  onPlay: () => void;
  onPopOut: () => void;
  onFullscreen: () => void;
  volumeButton: { accessibilityLabel: string; onPress: () => void; accessibilityState: { expanded: boolean }; icon: IconName };
  volume: { level: number; label: string; onChange: (level: number) => void } | null;
  scrubber: React.ReactNode;
  stylePicker: (ink: string, pill: ViewStyle) => React.ReactNode;
}> = ({
  controls, title, seed, position, light, playing, loading, time, length, renderArt, lyrics, lyricsOn, onLyrics,
  onPlay, onPopOut, onFullscreen, volumeButton, volume, scrubber, stylePicker,
}) => {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const tone = light ? LIGHT : DARK;
  const artHeight = Math.min(Math.round(width * 0.87), 440);
  const { liked = false } = controls;
  return (
    <View className="dark-surface" onLayout={(e) => { const next = Math.round(e.nativeEvent.layout.width); if (next > 0) setWidth(next); }}>
      <View style={{ height: artHeight || 320 }}>
        {artHeight > 0 && renderArt(artHeight)}
        {lyrics}
      </View>

      <View style={styles.words}>
        {!!controls.kicker && <Text style={[styles.kicker, { color: tone.soft }]}>{controls.kicker}</Text>}
        <Text numberOfLines={2} style={[styles.title, { color: tone.ink }]}>{title}</Text>
        {controls.meta}
      </View>

      <View style={styles.wave}>
        <DeckWave seed={seed} position={position} ink={tone.ink} />
        <View style={StyleSheet.absoluteFill}>{scrubber}</View>
      </View>
      <View style={styles.times}>
        <Text style={[styles.time, { color: tone.soft }]}>{time}</Text>
        <Text style={[styles.time, { color: tone.soft }]}>{length}</Text>
      </View>

      <View style={styles.keys}>
        <DeckKey icon="SkipBack" label={t("audioPost.previous")} tone={tone} onPress={controls.onPrevious} />
        <Pressable
          onPress={onPlay}
          accessibilityRole="button"
          accessibilityLabel={playing ? t("audioPost.pause") : t("audioPost.play")}
          style={({ pressed }) => [styles.play, pressed && { opacity: 0.85 }]}
        >
          <View pointerEvents="none" style={[styles.face, { backgroundColor: tone.key, borderWidth: 0 }]} />
          <View pointerEvents="none" style={styles.playFace}>
            <Icon name={loading ? "Loader" : playing ? "Pause" : "Play"} size={18} color={tone.keyInk} fill={loading ? undefined : tone.keyInk} />
            <Text style={[styles.playText, { color: tone.keyInk }]}>{playing ? t("audioPost.pause") : t("audioPost.play")}</Text>
          </View>
        </Pressable>
        <DeckKey icon="SkipForward" label={t("audioPost.next")} tone={tone} onPress={controls.onNext} />
        <DeckKey icon="Heart" label={t("music.likeSong", { defaultValue: "Like this song" })} tone={tone} onPress={controls.onLike} filled={liked} />
      </View>

      <View style={styles.options}>
        {stylePicker(tone.ink, { height: 44, paddingLeft: 14, paddingRight: 12, borderRadius: 10, backgroundColor: tone.quiet, boxShadow: `inset 0px 0px 0px 1px ${tone.line}` } as ViewStyle)}
        <View style={styles.tools}>
          <DeckKey bare icon="MicVocal" label={t("audioPost.lyrics")} tone={tone} onPress={onLyrics} on={lyricsOn} />
          <DeckKey bare icon="PictureInPicture2" label={t("audioPost.popOut")} tone={tone} onPress={onPopOut} />
          <DeckKey bare icon={volumeButton.icon} label={volumeButton.accessibilityLabel} tone={tone} onPress={volumeButton.onPress} expanded={volumeButton.accessibilityState.expanded} />
          <DeckKey bare icon="Maximize" label={t("common.fullscreen")} tone={tone} onPress={onFullscreen} />
        </View>
      </View>
      {volume && (
        <Slider minimumValue={0} maximumValue={1} step={0.01} value={volume.level} accessibilityLabel={volume.label}
          onValueChange={volume.onChange} minimumTrackTintColor={tone.ink} maximumTrackTintColor={tone.soft} thumbTintColor={tone.ink}
          style={styles.volume} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  words: { gap: 6, paddingTop: 14 },
  kicker: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.2 },
  wave: { height: WAVE_HEIGHT, marginTop: 14 },
  played: { position: "absolute", left: 0, top: 0, height: WAVE_HEIGHT, overflow: "hidden" },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  time: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
  keys: { flexDirection: "row", gap: 8, marginTop: 14 },
  key: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  face: { ...StyleSheet.absoluteFillObject, borderRadius: 10, borderWidth: 1 },
  play: { flex: 1, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  playFace: { flexDirection: "row", alignItems: "center", gap: 8 },
  playText: { fontSize: 15, fontWeight: "700" },
  options: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  tools: { flexDirection: "row", gap: 4 },
  volume: { width: "100%", height: 44 },
});

export default memo(AudioDeckView);
