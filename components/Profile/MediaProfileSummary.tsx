import React from "react";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import ProfileReveal from "./ProfileReveal";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import { countWord } from '../../libs/count-word';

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
  const reduced = useReducedMotion();
  // Only a collapsed profile needs clearance for the floating header buttons.
  const inset = !scroller ? 0 : expanded ? 16 : 56;
  const top = useSharedValue(inset);
  React.useLayoutEffect(() => {
    top.value = reduced ? inset : withTiming(inset, {
      duration: expanded ? 290 : 230,
      easing: Easing.bezier(0.22, 0.75, 0.22, 1),
    });
  }, [top, inset, expanded, reduced]);
  const spacing = useAnimatedStyle(() => ({ paddingTop: top.value }));
  const stat = (label: string, value?: number, onPress?: () => void) => value == null ? null : (
    <Pressable disabled={!onPress} onPress={onPress} style={styles.stat}>
      <Text style={styles.value}>{formatCount(value)}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.caption}>{countWord(label, value)}</Text>
    </Pressable>
  );
  const line = [
    { key: "followers", label: t("profile.followers"), value: followers, open: true },
    { key: "following", label: t("profile.following"), value: following, open: true },
    { key: "likes", label: t("profile.tabLikes"), value: likes, open: false },
  ].filter(item => item.value != null);
  const countsLine = (following != null || followers != null) && (
    <View style={styles.line}>
      {line.map((item, index) => {
        const press = item.open && props.onStatPress ? () => props.onStatPress?.(item.key as "following" | "followers") : undefined;
        return (
          <Pressable key={item.key} disabled={!press} onPress={press} hitSlop={{ top: 12, bottom: 12 }}>
            <Text style={styles.lineText}>
              {index > 0 && "  ·  "}
              <Text style={styles.lineValue}>{formatCount(item.value!)}</Text> {countWord(item.label, item.value)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  const counts = (following != null || followers != null) && (
    <View style={styles.stats}>
      {stat(t("profile.following"), following, props.onStatPress && (() => props.onStatPress?.("following")))}
      {stat(t("profile.followers"), followers, props.onStatPress && (() => props.onStatPress?.("followers")))}
      {stat(t("profile.tabLikes"), likes)}
    </View>
  );
  const more = (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle} hitSlop={8} style={[styles.more, !scroller && styles.channelMore]}>
      <Text style={[styles.caption, !scroller && styles.channelMoreText]}>{expanded ? t("copy.4fdd3b6201a2", { defaultValue: "less" }) : t("copy.187897ce0afc", { defaultValue: "more" })}</Text>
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
          {/* The picture hangs over the banner's edge, its buttons beside it. */}
          <View style={styles.channel}>
            <View style={styles.face}>{avatar}</View>
            <View style={styles.actions}>{actions}</View>
          </View>
          <View>{identity}</View>
          {countsLine}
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
  channel: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: -48 },
  face: { marginLeft: -4 },
  actions: { flex: 1, minWidth: 0, alignItems: "flex-end", paddingTop: 56 },
  line: { flexDirection: "row", flexWrap: "wrap", rowGap: 4 },
  lineText: { fontSize: 14, lineHeight: 20, color: "#aaa" },
  lineValue: { fontWeight: "700", color: "#fff" },
  stats: { flexDirection: "row", justifyContent: "center", gap: 12 },
  stat: { alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 64, flexShrink: 1, paddingHorizontal: 8 },
  value: { fontWeight: "700", fontSize: 17, color: "#fff" },
  caption: { fontSize: 13, color: "#aaaab2", marginTop: 1 },
  more: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44 },
  channelMore: { alignSelf: "flex-start", minHeight: 32 },
  channelMoreText: { fontSize: 14, fontWeight: "600", marginTop: 0 },
});
