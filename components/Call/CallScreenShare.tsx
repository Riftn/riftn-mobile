import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useCall } from "../../context/CallContext";
import { CallControl, Fill, useStage } from "./CallChrome";

/**
 * Sharing your whole phone screen into a call (voice or video, 1:1 or group).
 * Same words and the same "Stop" bar as the website. The button is only there
 * on builds that can do it, so an app update never shows a dead button.
 */
export function ScreenShareControl({ compact, direct }: { compact?: boolean; direct?: boolean }) {
  const { t } = useTranslation();
  const { screenShareAvailable, isSharingScreen, toggleScreenShare } = useCall();
  if (!screenShareAvailable && !isSharingScreen) return null;
  return (
    <CallControl
      icon="MonitorUp"
      label={isSharingScreen ? t("calls.stopSharing", { defaultValue: "Stop" }) : t("calls.shareScreen", { defaultValue: "Screen" })}
      onPress={toggleScreenShare}
      active={isSharingScreen}
      compact={compact}
      direct={direct}
    />
  );
}

/** "You're sharing your screen" with Stop, floating `top` under the status bar. `right` keeps it clear of your own camera. */
export function ScreenShareBar({ top, right = 16 }: { top: number; right?: number }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { palette } = useStage();
  const { isSharingScreen, toggleScreenShare } = useCall();
  if (!isSharingScreen) return null;
  return (
    <View style={[styles.float, { top: insets.top + top, paddingRight: right }]} pointerEvents="box-none">
      <View style={[styles.bar, { backgroundColor: palette.dock, borderColor: palette.line }]} accessibilityLiveRegion="polite">
        <View style={styles.dot} />
        <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {t("calls.sharingYourScreen", { defaultValue: "You're sharing your screen" })}
        </Text>
        <Pressable onPress={toggleScreenShare} accessibilityRole="button" hitSlop={10} style={({ pressed }) => [styles.stop, pressed && { opacity: 0.8 }]}>
          <Fill color={palette.fg} />
          <Text style={[styles.stopText, { color: palette.onFg }]}>{t("calls.stopSharing", { defaultValue: "Stop" })}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  float: { position: "absolute", left: 0, right: 0, zIndex: 4, alignItems: "center", paddingLeft: 16 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, height: 40, maxWidth: "100%", paddingLeft: 12, paddingRight: 5, borderRadius: 999, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FF453A" },
  text: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
  stop: { height: 30, paddingHorizontal: 12, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  stopText: { fontSize: 13, fontWeight: "700" },
});
