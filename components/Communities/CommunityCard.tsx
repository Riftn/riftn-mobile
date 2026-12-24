import React, { memo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import EntityCover from "../covers/EntityCover";
import { storageImageSource } from "../../libs/cdnImage";
import Icon from "../ui/Icon";
import type { Community } from "../../types/community";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_INSET, minimalRow } from "../../theme/minimal";
import CommunityDescription from "./CommunityDescription";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";

interface Props {
  community: Community;
  role?: string;
  grouped?: boolean;
  onPress: () => void;
}

export function formatRelativeTime(dateString: string, t: TFunction): string {
  const diffDays = Math.floor((Date.now() - new Date(dateString).getTime()) / 86400000);
  if (diffDays < 1) return t("communities.time.today");
  if (diffDays === 1) return t("communities.time.yesterday");
  if (diffDays < 7) return t("communities.time.days", { count: diffDays });
  if (diffDays < 30) return t("communities.time.weeks", { count: Math.floor(diffDays / 7) });
  if (diffDays < 365) return t("communities.time.months", { count: Math.floor(diffDays / 30) });
  return t("communities.time.years", { count: Math.floor(diffDays / 365) });
}

const CommunityCard: React.FC<Props> = ({ community, role, onPress, grouped }) => {
  const { t } = useTranslation();
  const { isMinimal, isLight, themeChoice, theme } = useAppTheme();
  const darkCover = theme === "immersive" && isLight;
  const isOwner = role === "owner";
  // The banner fills the full-width row behind the text.
  const { width: rowWidth } = useWindowDimensions();

  return (
    <TouchableOpacity className={darkCover ? "dark-surface" : undefined} onPress={onPress}
      onLongPress={() => holdPage({ title: community.name, sub: community.description, image: community.avatar_url, url: ShareLinks.community(community.slug), open: onPress })}
      activeOpacity={0.75} style={[
      styles.card,
      darkCover && { backgroundColor: "#101010" },
      isMinimal && styles.minimalCard,
      themeChoice === "colourful" && (grouped ? styles.group : styles.colourful),
    ]}>
      {/* In a box of its own: a picture straight in the card counts as media, and
          the light themes then keep every word on it white. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {community.banner_url ? (
          <Image
            source={storageImageSource(community.banner_url, rowWidth)}
            style={[styles.bannerBg, darkCover && { opacity: 1 }]}
            contentFit="cover"
          />
        ) : (
          <EntityCover kind="community" source={{ id: community.id, title: community.name }} variant="scene" style={[styles.bannerBg, darkCover && { opacity: 1 }]} />
        )}
        <View style={[styles.bannerScrim, darkCover ? styles.coverShade : isLight && styles.bannerScrimLight]} />
      </View>
      <View style={[styles.avatarWrap, themeChoice === "colourful" && styles.avatarRim]}>
        {community.avatar_url ? (
          <Image source={storageImageSource(community.avatar_url, 48)} style={styles.avatar} contentFit="cover" />
        ) : (
          <Icon name="Users" size={22} color={darkCover ? "#fff" : "#808089"} />
        )}
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>
            {community.name}
          </Text>
          {community.is_private && <Icon name="Lock" size={12} color={darkCover ? "#fff" : "#808089"} />}
          {isOwner && (
            <View style={styles.ownerBadge}>
              <Text style={styles.ownerText}>{t("communities.owner")}</Text>
            </View>
          )}
          <View style={[styles.timeBadge, isLight && !darkCover && styles.timeBadgeLight]}>
            <Icon name="Clock" size={11} color={darkCover ? "#fff" : "#a1a1aa"} />
            <Text style={styles.timeText} numberOfLines={1}>
              {formatRelativeTime(community.created_at, t)}
            </Text>
          </View>
        </View>
        {community.description ? (
          <CommunityDescription text={community.description} style={styles.desc} singleLine />
        ) : (
          <Text style={styles.desc} numberOfLines={1}>
            {t("communities.noDescription")}
          </Text>
        )}
        {theme === "immersive" && role && !isOwner && (
          <Text style={styles.joined}>{t("communities.joined", { defaultValue: "Joined" })}</Text>
        )}
        <Text style={styles.members}>
          {t("communities.memberCount", { count: formatCompactNumber(community.member_count) })}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  colourful: { borderRadius: 18, borderColor: "#56458a", borderWidth: 1, backgroundColor: "#251d4a" },
  group: { borderRadius: 17, borderWidth: 0, marginBottom: 0, backgroundColor: "transparent" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    marginBottom: 8,
    overflow: "hidden",
    position: "relative",
  },
  // Minimal: the card becomes a list row — no fill, outline or gap, one
  // hairline underneath. The banner still washes the row as media.
  minimalCard: {
    ...minimalRow,
    marginBottom: 0,
    paddingLeft: MINIMAL_INSET,
  },
  bannerBg: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.35,
  },
  bannerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  coverShade: { backgroundColor: "rgba(0,0,0,0.65)" },
  // Other light themes wash the banner with white, not black. Written as hsla so
  // the light colour pass (libs/jsx/tone) leaves it as it is.
  bannerScrimLight: { backgroundColor: "hsla(0,0%,100%,0.55)" },
  // Last item in the title row, pushed to the right edge. It never shrinks,
  // so a long name ellipsizes before it instead of running underneath.
  timeBadge: {
    marginLeft: "auto",
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  timeBadgeLight: { backgroundColor: "hsla(0,0%,100%,0.85)", borderColor: "hsla(0,0%,0%,0.08)" },
  timeText: { color: "#d4d4d8", fontSize: 12, fontWeight: "600" },
  avatarRim: { boxShadow: "0 0 0 1px rgba(199,154,255,0.32), 0 3px 9px rgba(9,5,33,0.4)" },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    zIndex: 1,
  },
  avatar: { width: "100%", height: "100%" },
  body: { flex: 1, minWidth: 0, zIndex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { color: "#fff", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  ownerBadge: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  ownerText: { color: "#e4e4e7", fontSize: 12, fontWeight: "600" },
  desc: { color: "#fff", fontSize: 12, marginTop: 2 },
  joined: {
    alignSelf: "flex-start", marginTop: 4, paddingHorizontal: 8, paddingVertical: 3,
    backgroundColor: "#103D30", color: "#D1FAE5", borderRadius: 10, fontSize: 12, fontWeight: "600",
  },
  members: { color: "#fff", fontSize: 12, marginTop: 4 },
});

export default memo(CommunityCard);
