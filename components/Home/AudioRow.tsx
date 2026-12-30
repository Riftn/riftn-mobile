/**
 * AudioRow: a music post in the feed
 * ==================================
 * One short row, as on web (`audio-row.css`): cover, title, waveform, time and
 * play. AudioPostPlayer owns the sound; the opened post keeps the big player.
 *
 * @module components/Home/AudioRow
 */

import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import { LookFade } from "./ImmersiveLooks";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { DeckWave } from "./AudioDeck";
import { SongRecord } from "./SongRecord";

export const AudioRow: React.FC<{
  title: string;
  cover?: string;
  /** The artist's picture, on the record drawn for a song without a cover. */
  artist?: string;
  /** A small chip above the time. */
  badge?: React.ReactNode;
  seed: string;
  position: SharedValue<number>;
  light: boolean;
  playing: boolean;
  loading: boolean;
  playGlyph: (color: string) => React.ReactNode;
  time: string;
  onPlay: () => void;
  /** Opens the post. */
  onOpen?: () => void;
  /** Immersive: the cover edge to edge with the name and the wave over its foot. */
  big?: boolean;
  /** Wraps the waveform in the seek gesture. */
  seekable: (wave: React.ReactElement) => React.ReactNode;
}> = ({ title, cover, artist, badge, seed, position, light, playing, loading, playGlyph, time, onPlay, onOpen, big, seekable }) => {
  const { t } = useTranslation();
  const ink = light ? "#111114" : "#ffffff";
  const keyInk = light ? "#ffffff" : "#0b0b0d";
  if (big) {
    return (
      <KeepDarkScope>
        <View className="dark-surface" style={styles.big}>
          <Pressable accessible={false} onPress={onOpen} style={StyleSheet.absoluteFill}>
            {(cover || artist) && <Image source={{ uri: cover || artist }} style={StyleSheet.absoluteFill} />}
          </Pressable>
          <LookFade />
          <View pointerEvents="box-none" style={styles.bigFoot}>
            <View style={styles.song}>
              <Text numberOfLines={2} onPress={onOpen} suppressHighlighting style={styles.bigTitle}>{title}</Text>
              {seekable(<DeckWave seed={seed} position={position} ink="#ffffff" bars={44} height={40} />)}
            </View>
            <Pressable
              onPress={onPlay}
              accessibilityRole="button"
              accessibilityLabel={playing ? t("audioPost.pause") : t("audioPost.play")}
              style={({ pressed }) => [styles.bigKey, pressed && { opacity: 0.85 }]}
            >
              <View pointerEvents="none" style={[styles.face, { borderRadius: 26, backgroundColor: "#ffffff" }]} />
              <View pointerEvents="none">{loading ? <Icon name="Loader" size={20} color="#0b0b0d" /> : playGlyph("#0b0b0d")}</View>
            </Pressable>
          </View>
        </View>
      </KeepDarkScope>
    );
  }
  return (
    <View className="dark-surface" style={styles.row}>
      <Pressable accessible={false} onPress={onOpen}>
        {cover ? <Image source={{ uri: cover }} style={styles.cover} /> : <SongRecord size={72} label={artist} />}
      </Pressable>
      <View style={styles.song}>
        <Text numberOfLines={2} onPress={onOpen} suppressHighlighting style={[styles.title, { color: ink }]}>{title}</Text>
        {seekable(<DeckWave seed={seed} position={position} ink={ink} bars={36} height={24} />)}
      </View>
      <View style={styles.side}>
        {badge}
        <Text style={[styles.time, { color: ink }]}>{time}</Text>
      </View>
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={playing ? t("audioPost.pause") : t("audioPost.play")}
        style={({ pressed }) => [styles.key, pressed && { opacity: 0.85 }]}
      >
        {/* The fill is a child: one on the pressable gets repainted as theme glass. */}
        <View pointerEvents="none" style={[styles.face, { backgroundColor: ink }]} />
        <View pointerEvents="none">
          {loading ? <Icon name="Loader" size={18} color={keyInk} /> : playGlyph(keyInk)}
        </View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72 },
  big: { width: "100%", aspectRatio: 1, maxHeight: 640, overflow: "hidden", backgroundColor: "#1b1b1e" },
  bigFoot: { position: "absolute", left: 16, right: 16, bottom: 16, flexDirection: "row", alignItems: "flex-end", gap: 14 },
  bigTitle: { color: "#ffffff", fontSize: 24, lineHeight: 29, fontWeight: "700", letterSpacing: -0.2 },
  bigKey: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  cover: { width: 72, height: 72, borderRadius: 10 },
  song: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  side: { alignItems: "flex-end", gap: 6 },
  time: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
  key: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  face: { ...StyleSheet.absoluteFillObject, borderRadius: 22 },
});
