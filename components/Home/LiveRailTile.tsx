/**
 * LiveRailTile – one livestream or replay in a sideways row, built exactly like
 * a Shorts rail tile (ShortsGridCard at carousel width): same size, corners,
 * shade, creator row on top, views and likes at the bottom. The only addition
 * is the LIVE (or Replay) badge, so a stream on air still reads as live.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import BadgeArtwork from "../common/BadgeArtwork";
import Icon from "../ui/Icon";
import { PostLikeIcon } from "../ui/PostLikeIcon";
import { getBadgeHoverOpticalStyle } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";

export const LIVE_TILE_WIDTH = 120;
export const LIVE_TILE_GAP = 6;
/** Dark behind the name and the numbers, clear over the picture. */
const SHADE = ["rgba(0,0,0,0.6)", "rgba(0,0,0,0.08)", "rgba(0,0,0,0.08)", "rgba(0,0,0,0.65)"] as const;

export type LiveRailItem = {
  id: string;
  title?: string;
  name: string;
  avatar?: string;
  thumb?: string;
  isLive?: boolean;
  views?: number;
  /** Left out when the list did not say. */
  likes?: number;
  /** The creator's badge picture, when they hold and show one. */
  badge?: number | null;
};

export default function LiveRailTile({ item, onPress }: { item: LiveRailItem; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.title || item.name} onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      {!!item.thumb && <Image source={{ uri: item.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />}
      <LinearGradient colors={SHADE} locations={[0, 0.35, 0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.topInfo} pointerEvents="none">
        <Avatar uri={item.avatar} size={20} name={item.name} />
        <Text style={styles.username} numberOfLines={1}>{item.name}</Text>
        {item.badge ? (
          <BadgeArtwork source={item.badge} style={getBadgeHoverOpticalStyle(item.badge, 10, 0, 11)} contentFit="contain" />
        ) : null}
      </View>
      <View style={styles.bottomInfo} pointerEvents="none">
        <View style={styles.badge}>
          {item.isLive ? <View style={styles.dot} /> : <Icon name="Play" size={9} color="#fff" />}
          <Text style={styles.badgeText}>{item.isLive ? t("live.liveBadge") : t("stories.activity.replay")}</Text>
        </View>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Icon name="Eye" size={10} strokeWidth={1.6} color="#EDEDED" />
            <Text style={styles.statText}>{formatCompactNumber(item.views ?? 0)}</Text>
          </View>
          {item.likes != null && (
            <View style={styles.stat}>
              <PostLikeIcon size={10} strokeWidth={1.6} color="#EDEDED" />
              <Text style={styles.statText}>{formatCompactNumber(item.likes)}</Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: LIVE_TILE_WIDTH, aspectRatio: 9 / 16, borderRadius: 12, overflow: "hidden", backgroundColor: "#1A1A1A" },
  topInfo: { position: "absolute", top: 8, left: 8, right: 8, flexDirection: "row", alignItems: "center", columnGap: 4, padding: 3 },
  username: { flexShrink: 1, color: "#FFFFFF", fontSize: 10, lineHeight: 11, fontWeight: "500", letterSpacing: -0.1, includeFontPadding: false },
  bottomInfo: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 8, paddingBottom: 8, rowGap: 6 },
  stats: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", columnGap: 4, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 6, paddingVertical: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#ef4444" },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase", includeFontPadding: false },
  stat: { flexDirection: "row", alignItems: "center", columnGap: 3 },
  statText: { color: "#EDEDED", fontSize: 10, fontWeight: "500", includeFontPadding: false },
});
