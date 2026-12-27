/**
 * SectionHeader — the title line above every shelf on the Music feed.
 * Mirrors web's `SectionHeader` in MusicFeed: icon, title, optional count, and
 * a "See all" that switches sub-tab.
 *
 * @module components/Music/SectionHeader
 */

import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";

import { FEED_SIDE } from "../Home/feedLayout";
import Icon, { type IconName } from "../ui/Icon";

const SectionHeader: React.FC<{
  icon: IconName;
  title: string;
  count?: number;
  onSeeAll?: () => void;
  /** Opens or closes the shelf's own search box. */
  onSearch?: () => void;
}> = ({ icon, title, count, onSeeAll, onSearch }) => {
  const { t } = useTranslation();
  return (
  <View style={styles.row}>
    <View style={styles.left}>
      <Icon name={icon} size={20} color="#FFFFFF" />
      <Text style={styles.title}>{title}</Text>
      {count !== undefined && count > 0 && <Text style={styles.count}>({count})</Text>}
    </View>
    {!!onSearch && (
      <TouchableOpacity
        onPress={onSearch}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={`${t("common.search", { defaultValue: "Search" })}: ${title}`}
      >
        <Icon name="Search" size={18} color="rgba(255,255,255,0.7)" />
      </TouchableOpacity>
    )}
    {!!onSeeAll && (
      <TouchableOpacity onPress={onSeeAll} hitSlop={8} style={styles.seeAll} accessibilityRole="button">
        <Text style={styles.seeAllText}>{t("stages.seeAll")}</Text>
        <Icon name="ChevronRight" size={15} color="rgba(255,255,255,0.6)" />
      </TouchableOpacity>
    )}
  </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: FEED_SIDE,
    marginBottom: 12,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 18,
    lineHeight: 28,
    fontWeight: "700",
  },
  count: {
    // web: text-zinc-500 font-normal text-sm
    color: "#71717a",
    fontSize: 14,
  },
  seeAll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  seeAllText: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 13,
  },
});

export default React.memo(SectionHeader);
