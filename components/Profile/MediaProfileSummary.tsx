import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { formatCount } from "../../libs/format-count";

type Props = {
  centered: boolean;
  avatar: React.ReactNode;
  identity: React.ReactNode;
  actions: React.ReactNode;
  bio: React.ReactNode;
  following?: number;
  followers?: number;
  likes?: number;
  onStatPress?: (key: "following" | "followers") => void;
  expanded: boolean;
  toggle: () => void;
};

export default function MediaProfileSummary(props: Props) {
  const { t } = useTranslation();
  const { centered, avatar, identity, actions, bio, following, followers, likes, expanded, toggle } = props;
  const stat = (label: string, value?: number, onPress?: () => void) => value == null ? null : (
    <Pressable disabled={!onPress} onPress={onPress} style={styles.stat}>
      <Text style={styles.value}>{formatCount(value)}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.caption}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.root, centered && styles.center]}>
      {centered ? <>{avatar}{identity}</> : (
        <View style={styles.channel}>{avatar}<View style={styles.info}>{identity}</View></View>
      )}
      {(following != null || followers != null) && (
        <View style={[styles.stats, centered && styles.centerStats]}>
          {stat(t("profile.following"), following, props.onStatPress && (() => props.onStatPress?.("following")))}
          {stat(t("profile.followers"), followers, props.onStatPress && (() => props.onStatPress?.("followers")))}
          {stat(t("profile.tabLikes"), likes)}
        </View>
      )}
      {actions}
      {bio}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle} style={styles.more}>
        <Text style={styles.caption}>{expanded ? t("copy.4fdd3b6201a2", { defaultValue: "less" }) : t("copy.187897ce0afc", { defaultValue: "more" })}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} color="#aaa" size={14} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  center: { alignItems: "center", paddingTop: 22 },
  channel: { flexDirection: "row", alignItems: "center", gap: 16 },
  info: { flex: 1, minWidth: 0 },
  stats: { flexDirection: "row", gap: 12, paddingVertical: 4 },
  centerStats: { justifyContent: "center", width: "100%" },
  stat: { alignItems: "center", justifyContent: "center", minHeight: 44, flexShrink: 1, paddingHorizontal: 8 },
  value: { fontWeight: "700", fontSize: 17, color: "#fff" },
  caption: { fontSize: 13, color: "#aaaab2", marginTop: 1 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 36 },
});
