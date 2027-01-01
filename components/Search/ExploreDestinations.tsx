import React, { useMemo } from "react";
import { Keyboard, StyleSheet, Text, TouchableOpacity } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { ARCADE_GAMES } from "../../config/arcade-games";
import { useAppTheme } from "../../context/ThemeContext";
import { useKidsModeLock } from "../../hooks/useKidsModeLock";
import { openInApp } from "../../libs/links.utils";
import { exploreDestinations } from "../../libs/navSearch";
import { ScreenNames } from "../../navigation/ScreenNames";
import { menuRoute, useAllowedMenuItems } from "../Home/AppDrawer";
import { CHIP_FADE, FadeEdgeRow } from "../ui/FadeEdgeRow";
import Icon from "../ui/Icon";
import { useThemePanelMaterial } from "../ui/ThemePanel";
import { EXPLORE_GUTTER } from "./ExploreSection";

/** Keep local matches visible while people and posts load, even if neither returns a row. */
export function useExploreDestinations(query: string) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const material = useThemePanelMaterial();
  const navigation = useNavigation();
  const allowed = useAllowedMenuItems();
  const kids = useKidsModeLock();
  const items = useMemo(
    () => kids ? [] : exploreDestinations(allowed, ARCADE_GAMES, query, (key, fallback) => t(key, fallback)),
    [allowed, kids, query, t],
  );
  if (!items.length) return null;

  return (
    <FadeEdgeRow key={query} fadeWidth={CHIP_FADE} style={styles.row} contentContainerStyle={styles.content}>
      {items.map(item => {
        const game = "slug" in item;
        const label = game ? item.title : t(item.labelKey);
        return (
          <TouchableOpacity
            key={game ? item.slug : item.labelKey}
            accessibilityRole="link"
            accessibilityLabel={label}
            style={[styles.pill, { borderColor: colors.border }, material]}
            onPress={() => {
              Keyboard.dismiss();
              if (game) navigation.dispatch(menuRoute(ScreenNames.ArcadeGame, { slug: item.slug }));
              else if (item.url) openInApp(item.url);
              else if (item.screen) navigation.dispatch(menuRoute(item.screen, item.params, item.tab));
            }}
          >
            <Icon name={game ? "Gamepad2" : item.icon} size={18} color={colors.foreground} />
            <Text style={[styles.label, { color: colors.foreground }]} numberOfLines={1}>{label}</Text>
          </TouchableOpacity>
        );
      })}
    </FadeEdgeRow>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, marginBottom: 12 },
  content: { gap: 8, paddingHorizontal: EXPLORE_GUTTER },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 8,
  },
  label: { fontSize: 14, fontWeight: "600" },
});
