/**
 * The cover a small tile wears when its post is rated mature: grids, search
 * results and quotes, where there is no room for the full warning card.
 * Opening the tile leads to the post, which asks there (MatureContentGate).
 * Like that card it shows no preview at all, so callers leave the picture out.
 */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useUser } from "../../context/AuthContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { MATURE_CONTENT_ENABLED } from "../../config/storefront";

/** Same rule as useMatureGate, without the per-post reveal. */
export function useMatureCovered(contentRating?: string): boolean {
  const user = useUser() as { showMatureContent?: boolean } | null;
  const { matureWarning } = useAppPrefs();
  if (contentRating !== "mature") return false;
  return !MATURE_CONTENT_ENABLED || user?.showMatureContent !== true || matureWarning;
}

const MatureTileCover: React.FC = () => {
  const { t } = useTranslation();
  return (
    <View testID="mature-tile-cover" className="dark-surface" pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cover]}>
      <Icon name="EyeOff" size={20} color="hsla(0,0%,100%,1)" />
      <Text style={styles.label}>{t("upload.matureContent")}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  cover: { alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 8, backgroundColor: "hsla(240,6%,11%,1)" },
  label: { color: "hsla(0,0%,100%,1)", fontSize: 11, lineHeight: 14, fontWeight: "600", textAlign: "center" },
});

export default MatureTileCover;
