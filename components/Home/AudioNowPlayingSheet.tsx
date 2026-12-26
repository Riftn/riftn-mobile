/**
 * AudioNowPlayingSheet — the corner player opened up
 * ==================================================
 * The song, its controls and the songs that play after it. Opens from a tap
 * on the corner player on any screen, over that screen. The corner player's
 * engine keeps the song, so opening and closing this never interrupts it.
 *
 * @module components/Home/AudioNowPlayingSheet
 */

import React, { memo, useCallback, useEffect, useRef } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { Easing, useSharedValue, withTiming } from "react-native-reanimated";

import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { KitButton } from "../page/PageKit";
import { useAppTheme } from "../../context/ThemeContext";
import { useUpNext } from "../../hooks/useUpNext";
import { getCachedHue } from "../../libs/audioHueState";
import {
  playAudioQueueAt,
  seekAudioPost,
  skipAudioQueue,
  STATUS_TICK_MS,
  toggleAudioPost,
  toggleAudioQueueShuffle,
  useAudioPostPlayback,
  type AudioPostTrack,
} from "../../libs/audio-post-playback";
import { ScrubSurface, SeekBar, fmtDuration, useSeekSurface } from "./AudioPostPlayer";

const noop = () => {};
const PLACEHOLDER_ROWS = [0, 1, 2, 3, 4];

const Art: React.FC<{ url?: string; size: number; radius: number }> = ({ url, size, radius }) => (
  <View style={[styles.art, { width: size, height: size, borderRadius: radius }]}>
    {url ? (
      <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
    ) : (
      <Icon name="AudioLines" size={Math.round(size * 0.4)} color="#808089" />
    )}
  </View>
);

const UpNextRow = memo(({ track, pos }: { track: AudioPostTrack; pos: number }) => (
  <TouchableOpacity onPress={() => playAudioQueueAt(pos)} activeOpacity={0.7} style={styles.row} accessibilityRole="button" accessibilityLabel={`${track.title}, ${track.artist}`}>
    <Art url={track.artworkUrl} size={44} radius={8} />
    <View style={styles.words}>
      <Text style={styles.rowTitle} numberOfLines={1}>{track.title}</Text>
      <Text style={styles.rowArtist} numberOfLines={1}>{track.artist}</Text>
    </View>
  </TouchableOpacity>
));
UpNextRow.displayName = "UpNextRow";

/** Apart from the player above it, which redraws with every tick of the song. */
const UpNextList = memo(({ tracks, queuePos, isLoading, isError, onRetry }: {
  tracks: AudioPostTrack[];
  queuePos: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) => {
  const { t } = useTranslation();
  const next = tracks.slice(queuePos + 1);
  if (!next.length && !isLoading && !isError) return null;
  return (
    <View style={styles.list}>
      <Text style={styles.heading}>{t("editor.present.upNext")}</Text>
      <SheetScrollView style={styles.scroll} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {next.map((track, index) => <UpNextRow key={track.tokenId} track={track} pos={queuePos + 1 + index} />)}
        {!next.length && isLoading && PLACEHOLDER_ROWS.map((row) => (
          <View key={row} style={styles.row}>
            <View style={styles.boneArt} />
            <View style={styles.words}>
              <View style={[styles.bone, { width: "60%" }]} />
              <View style={[styles.bone, { width: "40%" }]} />
            </View>
          </View>
        ))}
        {!next.length && !isLoading && isError && (
          <View style={styles.retry}>
            <KitButton variant="quiet" label={t("common.tryAgain")} onPress={onRetry} />
          </View>
        )}
      </SheetScrollView>
    </View>
  );
});
UpNextList.displayName = "UpNextList";

const PlayerBody: React.FC<{ open: boolean }> = ({ open }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const { tokenId, track, isPlaying, isLoading, progress, currentTime, duration, tracks, queueLength, queuePos, shuffle } = useAudioPostPlayback();
  const upNext = useUpNext(open, tokenId, queueLength);

  // Follows the engine, except while a finger holds the bar (as the corner player).
  const position = useSharedValue(progress);
  const dragging = useRef(false);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const glideMs = isPlaying ? STATUS_TICK_MS : 100;
  useEffect(() => {
    if (dragging.current) return;
    position.value = withTiming(progress, { duration: glideMs, easing: Easing.linear });
  }, [progress, position, glideMs]);
  const onScrubStart = useCallback(() => { dragging.current = true; }, []);
  const onCommit = useCallback((ratio: number) => {
    dragging.current = false;
    seekAudioPost(ratio);
  }, []);
  const onCancel = useCallback(() => {
    dragging.current = false;
    position.value = withTiming(progressRef.current, { duration: 120, easing: Easing.linear });
  }, [position]);
  const seek = useSeekSurface({ position, onScrubStart, onScrub: noop, onCommit, onCancel, claimOnStart: true });

  if (!tokenId || !track) return null;
  const inPlaylist = queueLength > 1;
  const atEnd = queuePos + 1 >= queueLength;

  return (
    <View style={styles.body}>
      <View style={styles.player}>
        <View style={styles.song}>
          <Art url={track.artworkUrl} size={80} radius={16} />
          <View style={styles.words}>
            <Text style={styles.title} numberOfLines={2}>{track.title}</Text>
            <Text style={styles.artist} numberOfLines={1}>{track.artist}</Text>
          </View>
        </View>

        <ScrubSurface surface={seek} style={styles.seek}>
          <SeekBar position={position} hue={getCachedHue()} ink={isLight} />
        </ScrubSurface>
        <View style={styles.times}>
          <Text style={styles.time}>{fmtDuration(currentTime)}</Text>
          <Text style={styles.time}>{fmtDuration(duration)}</Text>
        </View>

        <View style={styles.keys}>
          <View style={styles.key} />
          <TouchableOpacity onPress={() => skipAudioQueue(-1)} disabled={!inPlaylist} style={[styles.key, !inPlaylist && styles.off]} accessibilityRole="button" accessibilityLabel={t("audioPost.previous")}>
            <Icon name="SkipBack" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity onPress={toggleAudioPost} accessibilityRole="button" accessibilityLabel={isPlaying ? t("audioPost.pause") : t("audioPost.play")}>
            <View style={styles.playKey}>
              {isLoading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Icon name={isPlaying ? "Pause" : "Play"} size={22} color="#FFFFFF" fill="#FFFFFF" />}
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => skipAudioQueue(1)} disabled={atEnd} style={[styles.key, atEnd && styles.off]} accessibilityRole="button" accessibilityLabel={t("audioPost.next")}>
            <Icon name="SkipForward" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity onPress={toggleAudioQueueShuffle} disabled={!inPlaylist} accessibilityRole="button" accessibilityState={{ selected: shuffle }} accessibilityLabel={t("audioPost.shuffle")}>
            <View style={[styles.key, shuffle && styles.keyOn, !inPlaylist && styles.off]}>
              <Icon name="Shuffle" size={17} color="#FFFFFF" />
            </View>
          </TouchableOpacity>
        </View>
      </View>
      <UpNextList tracks={tracks} queuePos={queuePos} isLoading={upNext.isLoading} isError={upNext.isError} onRetry={upNext.retry} />
    </View>
  );
};

const AudioNowPlayingSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" panelHeight={Math.round(height * 0.8)}>
      <View style={styles.header}>
        <Text style={styles.heading}>{t("stages.nowPlaying")}</Text>
        <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.close} accessibilityRole="button" accessibilityLabel={t("common.close")}>
          <Icon name="X" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
      <PlayerBody open={visible} />
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: 8, paddingTop: 8 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  heading: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", paddingHorizontal: 20 },
  body: { flex: 1, gap: 16 },
  player: { paddingHorizontal: 20, paddingTop: 4 },
  song: { flexDirection: "row", alignItems: "center", gap: 16 },
  art: { overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#FFFFFF", fontSize: 16, lineHeight: 22, fontWeight: "600" },
  artist: { color: "rgba(255,255,255,0.65)", fontSize: 14 },
  seek: { marginTop: 16 },
  times: { flexDirection: "row", justifyContent: "space-between" },
  time: { color: "rgba(255,255,255,0.65)", fontSize: 12, fontVariant: ["tabular-nums"] },
  keys: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 8 },
  key: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  keyOn: { backgroundColor: "rgba(255,255,255,0.15)" },
  playKey: { width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
  off: { opacity: 0.4 },
  list: { flex: 1, gap: 4 },
  scroll: { flex: 1 },
  listContent: { paddingHorizontal: 12, paddingBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 8 },
  rowTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  rowArtist: { color: "rgba(255,255,255,0.65)", fontSize: 12 },
  boneArt: { width: 44, height: 44, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" },
  bone: { height: 12, borderRadius: 6, marginVertical: 3, backgroundColor: "rgba(255,255,255,0.08)" },
  retry: { alignItems: "center", paddingVertical: 24 },
});

export default AudioNowPlayingSheet;
