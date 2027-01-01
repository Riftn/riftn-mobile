import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import Icon, { type IconName } from "../ui/Icon";

export interface ScrollerActions {
  qualityPlayer?: import("expo-video").VideoPlayer | null;
  like: () => void;
  comment: () => void;
  share: () => void;
  tip?: () => void;
  /** Opens the subtitle languages for the Short on screen. */
  subtitles?: () => void;
}

interface TabsProps {
  filtersOnly?: boolean;
  filtersOpen?: boolean;
  onFilters?: () => void;
  onPost?: () => void;
  onClose: () => void;
}

export function ScrollerTabs({ filtersOnly, filtersOpen, onPost, onFilters, onClose }: TabsProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const tab = (label: string, selected: boolean, press?: () => void) => (
    <Pressable accessibilityRole={press ? "tab" : "header"} accessibilityState={{ selected }}
      onPress={press} style={[styles.tab, { borderBottomColor: selected ? colors.accent : "transparent" }]}>
      <Text style={[styles.tabText, !selected && styles.dim]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.tabs}>
      {!filtersOnly && tab(t("feedView.untitled"), !filtersOpen, onPost)}
      {tab(t("explorePage.filters"), !!filtersOpen || !!filtersOnly, onFilters)}
      <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} style={styles.close}>
        <Icon name="X" size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

interface ControlsProps {
  actions: ScrollerActions | null;
  run: (action: () => void) => void;
  volume?: number;
  muted: boolean;
  soundOnly: boolean;
  onToggleMute: () => void;
  onVolume: (value: number) => void;
}

export function ScrollerControls({ actions, run, volume, muted, soundOnly, onToggleMute, onVolume }: ControlsProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const shortcut = (icon: IconName, label: string, action: () => void) => (
    <Pressable accessibilityRole="button" onPress={() => run(action)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Icon name={icon} color="#fff" size={21} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
  const silent = muted || volume === 0;
  return (
    <>
      {actions && (
        <View style={styles.shortcuts}>
          {shortcut("Heart", t("reactionInfo.labels.like"), actions.like)}
          {shortcut("MessageSquare", t("settings.comments"), actions.comment)}
          {shortcut("Share2", t("postOptions.share"), actions.share)}
          {actions.tip && shortcut("Gem", t("comments.tip"), actions.tip)}
        </View>
      )}
      {volume != null && (
        <View style={styles.sound}>
          {soundOnly ? (
            <Pressable accessibilityRole="button" accessibilityLabel={silent ? t("common.unmute") : t("common.mute")}
              onPress={onToggleMute} style={styles.speaker}>
              <Icon name={silent ? "VolumeX" : "Volume2"} size={20} color="#fff" />
            </Pressable>
          ) : <Text style={styles.volume}>{t("editor.video.volumeTool")}</Text>}
          <Slider style={styles.slider} accessibilityLabel={t("editor.video.volumeTool")}
            value={silent ? 0 : volume} minimumTrackTintColor={colors.accent}
            maximumTrackTintColor="#52525b" thumbTintColor={colors.accent} onValueChange={onVolume} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", alignItems: "center", gap: 20, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#ffffff24" },
  tab: { minHeight: 48, flexShrink: 1, justifyContent: "center", borderBottomWidth: 2 },
  tabText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  dim: { color: "#b6b6bd" },
  close: { marginLeft: "auto", width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  shortcuts: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingVertical: 12 },
  action: { flex: 1, gap: 8, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 4, backgroundColor: "rgba(255,255,255,0.1)" },
  label: { textAlign: "center", fontSize: 12, fontWeight: "600", color: "#fff" },
  pressed: { opacity: 0.7 },
  sound: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 24 },
  speaker: { width: 44, height: 44, justifyContent: "center" },
  volume: { color: "#e5e7eb", fontSize: 15, fontWeight: "500", maxWidth: "45%" },
  slider: { flex: 1, height: 44 },
});
