import React from "react";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { inlineChannelStats } from "../../libs/immersiveLayout";
import ProfileReveal from "./ProfileReveal";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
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
  const { width, fontScale } = useWindowDimensions();
  const wide = inlineChannelStats(width, fontScale);
  const pins = React.useContext(ProfilePins);
  const reduced = useReducedMotion();
  // Only a collapsed profile needs clearance for the floating header buttons.
  const inset = scroller && !expanded ? 56 : 16;
  const top = useSharedValue(inset);
  React.useLayoutEffect(() => {
    top.value = reduced ? inset : withTiming(inset, {
      duration: expanded ? 290 : 230,
      easing: Easing.bezier(0.22, 0.75, 0.22, 1),
    });
  }, [top, inset, expanded, reduced]);
  const spacing = useAnimatedStyle(() => ({ paddingTop: top.value }));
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
      <View style={{ transform: [{ rotate: expanded ? "-90deg" : "90deg" }] }}>
        <Icon name="ChevronRight" color="#aaa" size={14} />
      </View>
    </Pressable>
  );
  return (
    <Animated.View style={[styles.root, scroller && styles.compact, spacing]}>
      {scroller ? (
        <>
          {/* Everything on one centre line: face, name, counts, buttons, bio. */}
          {avatar}
          <View style={styles.centre}>{identity}</View>
          {counts}
          {actions}
          <View style={styles.bio}>{bio}</View>
          {more}
        </>
      ) : (
        <>
          <View style={styles.channel}>
            {avatar}
            <View style={styles.info}>{identity}{wide && counts}</View>
          </View>
          {!wide && counts}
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 16, paddingTop: 16, gap: 8 },
  compact: { paddingBottom: 4, alignItems: "center" },
  bio: { alignSelf: "stretch" },
  centre: { maxWidth: "100%", alignItems: "center" },
  channel: { flexDirection: "row", alignItems: "center", gap: 16 },
  info: { flex: 1, minWidth: 0 },
  stats: { flexDirection: "row", gap: 12, paddingVertical: 4 },
  compactStats: { justifyContent: "center", gap: 12, paddingVertical: 0 },
  compactStat: { minWidth: 64 },
  stat: { alignItems: "center", justifyContent: "center", minHeight: 44, flexShrink: 1, paddingHorizontal: 8 },
  value: { fontWeight: "700", fontSize: 17, color: "#fff" },
  caption: { fontSize: 13, color: "#aaaab2", marginTop: 1 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44 },
});
