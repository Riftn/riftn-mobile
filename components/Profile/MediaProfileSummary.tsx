import React from "react";
import ProfileReveal from "./ProfileReveal";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { formatCount } from "../../libs/format-count";

export const ProfilePins = React.createContext<React.ReactNode>(null);

type Props = {
  scroller: boolean;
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
  const { scroller, avatar, identity, actions, bio, following, followers, likes, expanded, toggle } = props;
  const pins = React.useContext(ProfilePins);
  const stat = (label: string, value?: number, onPress?: () => void) => value == null ? null : (
    <Pressable disabled={!onPress} onPress={onPress} style={[styles.stat, scroller && styles.compactStat]}>
      <Text style={styles.value}>{formatCount(value)}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.caption}>{label}</Text>
    </Pressable>
  );
  const counts = (following != null || followers != null) && (
    <View style={[styles.stats, scroller && styles.compactStats]}>
      {stat(t("profile.following"), following, props.onStatPress && (() => props.onStatPress?.("following")))}
      {stat(t("profile.followers"), followers, props.onStatPress && (() => props.onStatPress?.("followers")))}
      {stat(t("profile.tabLikes"), likes)}
    </View>
  );
  const more = (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle} style={styles.more}>
      <Text style={styles.caption}>{expanded ? t("copy.4fdd3b6201a2", { defaultValue: "less" }) : t("copy.187897ce0afc", { defaultValue: "more" })}</Text>
      <Ionicons name={expanded ? "chevron-up" : "chevron-down"} color="#aaa" size={14} />
    </Pressable>
  );
  return (
    <View style={[styles.root, scroller && styles.compact]}>
      {scroller ? (
        <>
          <View style={styles.channel}>
            <View style={styles.info}>{identity}{counts}</View>
            {avatar}
          </View>
          {actions}
          {bio}
          {more}
        </>
      ) : (
        <>
          <View style={styles.channel}>{avatar}<View style={styles.info}>{identity}</View></View>
          {counts}
          {actions}
          {bio}
          {more}
        </>
      )}
      {pins && (
        <View style={{ marginTop: -8 }}>
          <ProfileReveal enabled open={expanded}><View style={{ paddingTop: 8 }}>{pins}</View></ProfileReveal>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  compact: { paddingTop: 56, paddingBottom: 8 },
  channel: { flexDirection: "row", alignItems: "center", gap: 16 },
  info: { flex: 1, minWidth: 0 },
  stats: { flexDirection: "row", gap: 12, paddingVertical: 4 },
  compactStats: { marginTop: 6, justifyContent: "space-between", gap: 6 },
  compactStat: { minWidth: 0, paddingHorizontal: 0, alignItems: "flex-start" },
  stat: { alignItems: "center", justifyContent: "center", minHeight: 44, flexShrink: 1, paddingHorizontal: 8 },
  value: { fontWeight: "700", fontSize: 17, color: "#fff" },
  caption: { fontSize: 13, color: "#aaaab2", marginTop: 1 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 36 },
});
