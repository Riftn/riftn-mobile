import React, { memo } from "react";
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import StatusWord from "../ui/StatusWord";
import EntityCover from "../covers/EntityCover";
import { storageImageSource } from "../../libs/cdnImage";
import Icon from "../ui/Icon";
import type { Community } from "../../types/community";
import { memberCountLabel } from "../../libs/member-count";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_INSET, minimalRow } from "../../theme/minimal";
import CommunityDescription from "./CommunityDescription";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";
import { SceneGlass } from "../page/tileGlass";
import { useFlatStyles, useSolidTop } from "../page/openPage";

interface Props {
  community: Community;
  role?: string;
  grouped?: boolean;
  onPress: () => void;
}

const CommunityCard: React.FC<Props> = ({ community, role, onPress, grouped }) => {
  const { t } = useTranslation();
  const { isMinimal, isLight, themeChoice, theme } = useAppTheme();
  const darkCover = theme === "immersive" && isLight;
  // Legacy: the picture comes in from the right, so the words stand on the page.
  // Dark Legacy has no box around a row either.
  const { openRow } = useFlatStyles();
  const page = useSolidTop();
  const cover = [styles.bannerBg, page && styles.fadingCover, darkCover && { opacity: 1 }];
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
      openRow,
      themeChoice === "colourful" && (grouped ? styles.group : styles.colourful),
    ]}>
      <SceneGlass />
      {/* In a box of its own: a picture straight in the card counts as media, and
          the light themes then keep every word on it white. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {community.banner_url ? (
          <Image
            source={storageImageSource(community.banner_url, rowWidth)}
            style={cover}
            contentFit="cover"
          />
        ) : (
          <EntityCover kind="community" source={{ id: community.id, title: community.name }} variant="scene" style={cover} />
        )}
        {page ? (
          <LinearGradient colors={[page, page, isLight ? "hsla(0,0%,100%,0)" : "rgba(0,0,0,0)"]} locations={FADE_AT} start={FADE_FROM} end={FADE_TO} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={[styles.bannerScrim, darkCover ? styles.coverShade : isLight && styles.bannerScrimLight]} />
        )}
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
            <StatusWord>{t("communities.owner")}</StatusWord>
          )}
        </View>
        {community.description && community.description.trim() !== community.name.trim() ? (
          <CommunityDescription text={community.description} style={styles.desc} singleLine />
        ) : null}
        {theme === "immersive" && role && !isOwner && (
          <StatusWord style={styles.joined}>{t("communities.joined", { defaultValue: "Joined" })}</StatusWord>
        )}
        <Text style={styles.members}>
          {memberCountLabel(t, community.member_count)}
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const FADE_AT = [0, 0.3, 0.75] as const;
const FADE_FROM = { x: 0, y: 0.5 };
const FADE_TO = { x: 1, y: 0.5 };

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
  fadingCover: { opacity: 0.42 },
  bannerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  coverShade: { backgroundColor: "rgba(0,0,0,0.65)" },
  // Other light themes wash the banner with white, not black. Written as hsla so
  // the light colour pass (libs/jsx/tone) leaves it as it is.
  bannerScrimLight: { backgroundColor: "hsla(0,0%,100%,0.55)" },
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
  desc: { color: "#fff", fontSize: 12, marginTop: 2 },
  joined: { marginTop: 4 },
  members: { color: "#fff", fontSize: 12, marginTop: 4 },
});

export default memo(CommunityCard);
