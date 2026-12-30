/**
 * A community as a Scroller tile: its cover on top, its picture, name, one line
 * and members below. Twin of the tiles on web's Communities page.
 */
import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import EntityCover from "../covers/EntityCover";
import Icon from "../ui/Icon";
import SkeletonBlock from "../Feed/SkeletonBlock";
import CommunityDescription from "./CommunityDescription";
import { storageImageSource } from "../../libs/cdnImage";
import { memberCountLabel } from "../../libs/member-count";
import type { Community } from "../../types/community";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";

export const CommunityTile = memo(function CommunityTile({ community, role, onPress }: {
  community: Community;
  role?: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={onPress}
      onLongPress={() => holdPage({ title: community.name, sub: community.description, image: community.avatar_url, url: ShareLinks.community(community.slug), open: onPress })}
      accessibilityRole="button" accessibilityLabel={community.name} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={styles.cover}>
        {community.banner_url
          ? <Image source={storageImageSource(community.banner_url, 200)} style={StyleSheet.absoluteFill} contentFit="cover" />
          : <EntityCover kind="community" source={{ id: community.id, title: community.name }} variant="scene" style={StyleSheet.absoluteFill} />}
      </View>
      <View style={styles.line}>
        <View style={styles.face}>
          {community.avatar_url
            ? <Image source={storageImageSource(community.avatar_url, 32)} style={StyleSheet.absoluteFill} contentFit="cover" />
            : <Icon name="Users" size={16} color="#A7A7AE" />}
        </View>
        <View style={styles.words}>
          <View style={styles.title}>
            <Text style={styles.name} numberOfLines={1}>{community.name}</Text>
            {community.is_private ? <Icon name="Lock" size={12} color="#A7A7AE" /> : null}
          </View>
          {community.description && community.description.trim() !== community.name.trim()
            ? <CommunityDescription text={community.description} style={styles.about} singleLine />
            : null}
          <Text style={styles.about} numberOfLines={1}>
            {memberCountLabel(t, community.member_count)}
            {role === "owner" ? ` · ${t("communities.owner")}` : ""}
          </Text>
        </View>
      </View>
    </Pressable>
  );
});

/** The tiles before their communities arrive, at the same size. */
export function CommunityTilesLoading() {
  return (
    <>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
          {[0, 1].map((side) => (
            <View key={side} style={{ flex: 1 }}>
              <SkeletonBlock style={{ aspectRatio: 1.6, borderRadius: 8 }} />
              <SkeletonBlock style={{ height: 12, borderRadius: 4, width: "70%", marginTop: 12 }} />
              <SkeletonBlock style={{ height: 12, borderRadius: 4, width: "45%", marginTop: 8 }} />
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  cover: { width: "100%", aspectRatio: 1.6, borderRadius: 8, overflow: "hidden", backgroundColor: "#1F1F22" },
  line: { flexDirection: "row", gap: 9, marginTop: 9 },
  face: { width: 32, height: 32, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#1F1F22" },
  words: { flex: 1, minWidth: 0 },
  title: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { flexShrink: 1, color: "#FFFFFF", fontSize: 14.5, lineHeight: 19, fontWeight: "700" },
  about: { color: "#A7A7AE", fontSize: 12.5, lineHeight: 17 },
});
