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
import { DeckWave } from "./AudioDeck";

export const AudioRow: React.FC<{
  title: string;
  cover?: string;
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
  /** Wraps the waveform in the seek gesture. */
  seekable: (wave: React.ReactElement) => React.ReactNode;
}> = ({ title, cover, seed, position, light, playing, loading, playGlyph, time, onPlay, onOpen, seekable }) => {
  const { t } = useTranslation();
  const ink = light ? "#111114" : "#ffffff";
  const keyInk = light ? "#ffffff" : "#0b0b0d";
  return (
    <View className="dark-surface" style={styles.row}>
      {!!cover && (
        <Pressable accessible={false} onPress={onOpen}>
          <Image source={{ uri: cover }} style={styles.cover} />
        </Pressable>
      )}
      <View style={styles.song}>
        <Text numberOfLines={2} onPress={onOpen} suppressHighlighting style={[styles.title, { color: ink }]}>{title}</Text>
        {seekable(<DeckWave seed={seed} position={position} ink={ink} bars={36} height={24} />)}
      </View>
      <Text style={[styles.time, { color: ink }]}>{time}</Text>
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
  cover: { width: 72, height: 72, borderRadius: 10 },
  song: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  time: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
  key: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  face: { ...StyleSheet.absoluteFillObject, borderRadius: 22 },
});
