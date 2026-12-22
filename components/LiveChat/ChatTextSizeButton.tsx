/**
 * "Aa" in a chat header: pick how big chat text is. Same pref as Settings →
 * Appearance → Chat text size (hooks/useAppPrefs `chatTextSize`).
 */
import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import WhenOpened from "../ui/WhenOpened";
import { useAppTheme, useThemeRootStyle } from "../../context/ThemeContext";
import { setAppPref, useAppPrefs } from "../../hooks/useAppPrefs";
import { CHAT_TEXT_SCALE, CHAT_TEXT_SIZES, isChatTextSize, type ChatTextSize } from "../../libs/chatTextSize";

const PREVIEW_BASE = 15;

export function useChatTextSizeLabels(): Record<ChatTextSize, string> {
  const { t } = useTranslation();
  return {
    small: t("chatTextSize.small", "Small"),
    default: t("chatTextSize.default", "Default"),
    large: t("chatTextSize.large", "Large"),
    larger: t("chatTextSize.larger", "Larger"),
    largest: t("chatTextSize.largest", "Largest"),
  };
}

/**
 * A slider, left smaller and right bigger, with a live preview line above it.
 * Same five steps and stored values as before, so a saved choice carries over.
 */
export function ChatTextSizePicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const prefs = useAppPrefs();
  const labels = useChatTextSizeLabels();
  const { colors } = useAppTheme();
  // The modal draws outside the themed root; System Light needs its variables here.
  const rootStyle = useThemeRootStyle();
  const size: ChatTextSize = isChatTextSize(prefs.chatTextSize) ? prefs.chatTextSize : "default";
  const index = Math.max(0, CHAT_TEXT_SIZES.indexOf(size));
  const pick = (v: number) => {
    const next = CHAT_TEXT_SIZES[Math.round(v)];
    if (next && next !== size) setAppPref("chatTextSize", next);
  };
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" blurIntensity={30}>
      <View style={[{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }, rootStyle]}>
        {/* Inline dark values: the tone pass (libs/jsx/tone.js) turns them for System Light. */}
        <Text className="text-xs text-center py-3 font-semibold uppercase tracking-widest" style={{ color: "#A1A1AA" }}>
          {t("settings.chatTextSize")}
        </Text>
        {/* Height fixed at the largest step, so the sheet never jumps while sliding. */}
        <View style={{ height: Math.ceil(PREVIEW_BASE * CHAT_TEXT_SCALE.largest * 1.3), justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text numberOfLines={1} style={{ color: "#FFFFFF", fontSize: PREVIEW_BASE * CHAT_TEXT_SCALE[size], lineHeight: Math.round(PREVIEW_BASE * CHAT_TEXT_SCALE[size] * 1.3) }}>
            {t("chatTextSize.preview")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 }}>
          <Text allowFontScaling={false} style={{ color: "#A1A1AA", fontSize: 12, fontWeight: "700", width: 14, textAlign: "center" }}>A</Text>
          <Slider
            style={{ flex: 1, height: 44 }}
            minimumValue={0}
            maximumValue={CHAT_TEXT_SIZES.length - 1}
            step={1}
            value={index}
            onValueChange={pick}
            minimumTrackTintColor={colors.foreground}
            maximumTrackTintColor={colors.border}
            thumbTintColor={colors.foreground}
            accessibilityLabel={t("chatTextSize.title")}
            accessibilityValue={{ text: labels[size] }}
          />
          <Text allowFontScaling={false} style={{ color: "#A1A1AA", fontSize: 20, fontWeight: "700", width: 14, textAlign: "center" }}>A</Text>
        </View>
      </View>
    </GlassModal>
  );
}

export default function ChatTextSizeButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("chatTextSize.title", "Text size")}
        hitSlop={6}
        style={{ height: 36, minWidth: 32, alignItems: "center", justifyContent: "center", flexDirection: "row" }}
      >
        <Text allowFontScaling={false} style={{ color: "#A1A1AA", fontSize: 13, fontWeight: "700" }}>A</Text>
        <Text allowFontScaling={false} style={{ color: "#A1A1AA", fontSize: 18, fontWeight: "700" }}>a</Text>
      </TouchableOpacity>
      <WhenOpened open={open}>
        {() => <ChatTextSizePicker visible={open} onClose={() => setOpen(false)} />}
      </WhenOpened>
    </>
  );
}
