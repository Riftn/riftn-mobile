/**
 * LiveRailTile – one livestream or replay in a sideways row, built exactly like
 * a Shorts rail tile (ShortsGridCard at carousel width): same size, corners,
 * shade, creator row on top and numbers at the bottom. The only addition is
 * the LIVE (or Replay) badge, so a stream on air still reads as live.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { formatCompactNumber } from "../../libs/numbers.util";

export const LIVE_TILE_WIDTH = 120;
export const LIVE_TILE_GAP = 6;

export type LiveRailItem = {
  id: string;
  title?: string;
  name: string;
  avatar?: string;
  thumb?: string;
  isLive?: boolean;
  views?: number;
};

export default function LiveRailTile({ item, onPress }: { item: LiveRailItem; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.title || item.name} onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      {!!item.thumb && <Image source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />}
      <View style={styles.overlay} pointerEvents="none" />
      <View style={styles.topInfo} pointerEvents="none">
        <Avatar uri={item.avatar} size={20} name={item.name} />
        <Text style={styles.username} numberOfLines={1}>{item.name}</Text>
      </View>
      <View style={styles.bottomInfo} pointerEvents="none">
        <View style={styles.badge}>
          {item.isLive ? <View style={styles.dot} /> : <Icon name="Play" size={9} color="#fff" />}
          <Text style={styles.badgeText}>{item.isLive ? t("live.liveBadge") : t("stories.activity.replay")}</Text>
        </View>
        {!!item.views && (
          <View style={styles.stat}>
            <Icon name="Eye" size={9} strokeWidth={1.6} color="#EDEDED" />
            <Text style={styles.statText}>{formatCompactNumber(item.views)}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: LIVE_TILE_WIDTH, aspectRatio: 9 / 16, borderRadius: 12, overflow: "hidden", backgroundColor: "#1A1A1A" },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },
  topInfo: { position: "absolute", top: 8, left: 8, right: 8, flexDirection: "row", alignItems: "center", columnGap: 4, padding: 3 },
  username: { flexShrink: 1, color: "#FFFFFF", fontSize: 10, lineHeight: 11, fontWeight: "500", letterSpacing: -0.1, includeFontPadding: false },
  bottomInfo: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 8, paddingBottom: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between", columnGap: 4 },
  badge: { flexDirection: "row", alignItems: "center", columnGap: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 6, paddingVertical: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#ef4444" },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase", includeFontPadding: false },
  stat: { flexDirection: "row", alignItems: "center", columnGap: 3 },
  statText: { color: "#EDEDED", fontSize: 10, fontWeight: "500", includeFontPadding: false },
});
