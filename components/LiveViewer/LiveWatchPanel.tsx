import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";

/** Leave room for the composer and its action buttons on wide tablets. */
export function livePanelWidth(width: number) {
  return width >= 1024 ? Math.min(416, Math.max(368, Math.round(width * 0.3))) : 0;
}

interface Props {
  width: number;
  open: boolean;
  onToggle: () => void;
  onOptions: () => void;
  children: React.ReactNode;
}

export default function LiveWatchPanel({ width, open, onToggle, onOptions, children }: Props) {
  const { t } = useTranslation();
  const safe = useSafeAreaInsets();
  const right = Math.max(12, safe.right);
  const bottom = Math.max(12, safe.bottom);
  if (!open) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={t("liveViewer.showChat")} onPress={onToggle}
        style={[styles.button, styles.reopen, { right, bottom: bottom + 40 }]}>
        <Icon name="MessageSquare" size={20} color="#fff" />
      </Pressable>
    );
  }
  return (
    <View style={[styles.room, { top: Math.max(12, safe.top), bottom, right, width: width - right }]}>
      <View style={styles.header}>
        <Text numberOfLines={1} style={styles.title}>{t("live.liveChat")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("postOptions.options")} onPress={onOptions} style={styles.button}>
          <Icon name="EllipsisVertical" size={20} color="#fff" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t("liveViewer.hideChat")} onPress={onToggle} style={styles.button}>
          <Icon name="X" size={18} color="#fff" />
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  room: {
    position: "absolute", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.18)",
    borderRadius: 16, backgroundColor: "#101010", paddingBottom: 12,
  },
  header: {
    flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 4, paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.12)",
  },
  title: { flex: 1, fontSize: 17, fontWeight: "700", color: "#fff" },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  reopen: { position: "absolute", borderRadius: 22, backgroundColor: "rgba(32,32,32,0.9)" },
});
