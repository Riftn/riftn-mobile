import React from "react";
import { ActivityIndicator, Text, TouchableOpacity, View, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "./Icon";
import type { AutoSaveStatus as Status } from "../../hooks/useAutoSave";

const MUTED = "#A1A1AA";

/**
 * The quiet line that replaces a Save button: "Saving…", then "Saved", or
 * "Not saved · Retry". Keeps one fixed footprint so nothing beside it moves.
 * Same as web's settings/AutoSaveStatus.
 */
export default function AutoSaveStatus({
  status,
  onRetry,
  align = "flex-end",
  style,
}: {
  status: Status;
  onRetry?: () => void;
  align?: "flex-start" | "flex-end";
  style?: ViewStyle;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityLiveRegion="polite"
      testID={`auto-save-${status}`}
      style={[{ minWidth: 96, height: 32, flexDirection: "row", alignItems: "center", justifyContent: align, gap: 6 }, style]}
    >
      {status === "saving" ? (
        <>
          <ActivityIndicator size="small" color={MUTED} style={{ transform: [{ scale: 0.7 }] }} />
          <Text style={{ color: MUTED, fontSize: 13, fontWeight: "500" }}>{t("autoSave.saving", { defaultValue: "Saving…" })}</Text>
        </>
      ) : status === "saved" ? (
        <>
          <Icon name="Check" size={14} color={MUTED} />
          <Text style={{ color: MUTED, fontSize: 13, fontWeight: "500" }}>{t("autoSave.saved", { defaultValue: "Saved" })}</Text>
        </>
      ) : status === "error" ? (
        <TouchableOpacity onPress={onRetry} accessibilityRole="button" activeOpacity={0.85} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ color: "#F87171", fontSize: 13, fontWeight: "500" }}>{t("autoSave.failed", { defaultValue: "Not saved" })} ·</Text>
          <Text style={{ color: "#F87171", fontSize: 13, fontWeight: "600", textDecorationLine: "underline" }}>{t("autoSave.retry", { defaultValue: "Retry" })}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
