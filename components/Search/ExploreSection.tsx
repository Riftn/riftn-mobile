/**
 * Explore's clean list: one titled section.
 *
 * The theme's own icon, the title, and a quiet text action on the right
 * ("See all", "Clear all"), then the rows. System and Minimal: no box, one
 * hairline between sections, a shared 16pt gutter. The canvas themes set each
 * section on the page's glass, so its words are not read straight off the
 * moving scene. Twin of web's ExploreListSection.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { PageSection, ThemeIcon, useKitColors } from "../page/PageKit";
import Icon from "../ui/Icon";
import { useRtlRows, onwardChevron } from "../../libs/rtl-rows";

export const EXPLORE_GUTTER = 16;

export function ExploreSection({
  icon,
  title,
  action,
  onAction,
  chevron = true,
  first = false,
  extra,
  children,
}: {
  icon: string;
  title: string;
  action?: string;
  onAction?: () => void;
  chevron?: boolean;
  /** A button that belongs to the whole section (Follow all), before the action. */
  extra?: React.ReactNode;
  /** The top section draws no hairline above itself. */
  first?: boolean;
  children: React.ReactNode;
}) {
  // Arabic and the other right-to-left languages: icon and title on the
  // right, the "See all" action at the left end (libs/rtl-rows).
  const rtl = useRtlRows();
  const { flat, scroller } = useKitColors();
  const body = (
    <>
      <View style={[styles.header, rtl && styles.reverse]}>
        <ThemeIcon icon={icon} size={24} />
        <Text className="text-white" style={[styles.title, rtl && styles.end]} numberOfLines={1}>{title}</Text>
        {extra}
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={10} style={[styles.action, rtl && styles.reverse]} accessibilityRole="button">
            <Text className="text-theme-neutrals-400" style={styles.actionText}>{action}</Text>
            {chevron ? <Icon name={onwardChevron(rtl)} size={14} color="#A1A1AA" /> : null}
          </Pressable>
        ) : null}
      </View>
      {children}
    </>
  );
  if (!flat && !scroller) return <PageSection style={styles.pane}>{body}</PageSection>;
  return (
    <View style={styles.section}>
      {first ? null : <View className="bg-theme-neutrals-800" style={styles.hairline} />}
      {body}
    </View>
  );
}

export const exploreRowStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  rank: { width: 20, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  name: { fontSize: 15, fontWeight: "600" },
  sub: { fontSize: 12.5, marginTop: 1 },
  flex: { flex: 1, minWidth: 0 },
});

const styles = StyleSheet.create({
  section: { paddingHorizontal: EXPLORE_GUTTER, paddingTop: 16, paddingBottom: 8 },
  pane: { padding: 12, marginBottom: 8 },
  hairline: { position: "absolute", top: 0, left: EXPLORE_GUTTER, right: EXPLORE_GUTTER, height: StyleSheet.hairlineWidth },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6, minHeight: 24 },
  title: { flex: 1, fontSize: 17, fontWeight: "700", letterSpacing: -0.2 },
  action: { flexDirection: "row", alignItems: "center", gap: 2 },
  actionText: { fontSize: 13, fontWeight: "500" },
  reverse: { flexDirection: "row-reverse" },
  end: { textAlign: "right" },
});
