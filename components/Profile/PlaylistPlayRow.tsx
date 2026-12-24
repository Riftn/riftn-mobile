import React, { useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import Icon from "../ui/Icon";
import { KitButton, useKitColors } from "../page/PageKit";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { playlistMedia, shuffled } from "../../libs/playlistPlay";
import { ScreenNames } from "../../navigation/ScreenNames";

type Kind = "music" | "videos";
type Busy = `${Kind}:${"play" | "shuffle"}` | null;

/**
 * Play all, at the top of a playlist or a Saved posts folder.
 *
 * Music plays in the corner player and keeps going through the list while you
 * browse (and with the app in the background) until you close it. Videos open
 * in the shorts viewer, the next one starting when the last ends. A list
 * holding both gets one button for each; a list of one kind gets Play all and
 * Shuffle. `loadAll` fetches the rest of a long list first.
 */
export default function PlaylistPlayRow({
  items,
  loadAll,
  onBeforeNavigate,
}: {
  items: readonly UnifiedFeedItem[];
  loadAll?: () => Promise<UnifiedFeedItem[]>;
  onBeforeNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const c = useKitColors();
  const untitled = t("audioPost.untitled");
  const creator = t("audioPost.creator");
  const shown = useMemo(() => playlistMedia(items, untitled, creator), [items, untitled, creator]);
  const [busy, setBusy] = useState<Busy>(null);

  const hasMusic = shown.tracks.length > 0;
  const hasVideos = shown.videos.length > 0;
  if (!hasMusic && !hasVideos) return null;

  const start = async (kind: Kind, shuffle: boolean) => {
    if (busy) return;
    setBusy(`${kind}:${shuffle ? "shuffle" : "play"}`);
    try {
      const rows = loadAll ? await loadAll().catch(() => null) : null;
      const media = rows ? playlistMedia(rows, untitled, creator) : shown;
      if (kind === "music") {
        // Required here, not at the top: the player engine (and its native
        // audio module) loads only once somebody presses play.
        const { playAudioQueue } = require("../../libs/audio-post-playback") as typeof import("../../libs/audio-post-playback");
        playAudioQueue(media.tracks.length ? media.tracks : shown.tracks, { shuffle });
        return;
      }
      const list = media.videos.length ? media.videos : shown.videos;
      const ordered = shuffle ? shuffled(list) : list;
      onBeforeNavigate?.();
      navigation.navigate(ScreenNames.ShortsViewer, {
        initialIndex: 0,
        initialItems: ordered,
        feedParams: { playlist: true },
      });
    } finally {
      setBusy(null);
    }
  };

  // The same ink KitButton gives its label.
  const primaryInk = c.primaryMaterial ? c.primaryInk : "#0B0B0C";
  const quietInk = c.primaryMaterial ? c.primaryInk : "#FFFFFF";
  const icon = (key: Busy, name: string, color: string, filled = false) =>
    busy === key
      ? <ActivityIndicator size="small" color={color} />
      : <Icon name={name as any} size={16} color={color} {...(filled ? { fill: color } : {})} />;

  if (hasMusic && hasVideos) {
    return (
      <View style={styles.row}>
        <KitButton label={t("audioPost.playMusic")} onPress={() => void start("music", false)} icon={icon("music:play", "Music", primaryInk)} />
        <KitButton variant="quiet" label={t("audioPost.playVideos")} onPress={() => void start("videos", false)} icon={icon("videos:play", "Play", quietInk, true)} />
      </View>
    );
  }

  const kind: Kind = hasMusic ? "music" : "videos";
  return (
    <View style={styles.row}>
      <KitButton label={t("audioPost.playAll")} onPress={() => void start(kind, false)} icon={icon(`${kind}:play`, "Play", primaryInk, true)} />
      <KitButton variant="quiet" label={t("audioPost.shuffle")} onPress={() => void start(kind, true)} icon={icon(`${kind}:shuffle`, "Shuffle", quietInk)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingBottom: 12 },
});
