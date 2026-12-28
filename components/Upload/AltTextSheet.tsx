import { CharCount } from "../ui/CharCount";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, Text, TextInput, TouchableOpacity, View } from "react-native";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { useRiseFocus } from "../../hooks/useRiseFocus";

/** The server's limit (dehub-stream-backend src/nft/media-descriptions), and Mastodon's. */
export const ALT_TEXT_MAX = 1500;

/**
 * The ALT pill on a composer preview. Outlined until the media has a
 * description, then a solid white pill with a tick, so a creator can see that
 * the text was saved. It sits on the photo, so it looks the same on every
 * theme: dark-surface keeps the theme's control pass from repainting it.
 */
export function AltTextPill({ hasText, onPress, className }: { hasText: boolean; onPress: () => void; className?: string }) {
  const { t } = useTranslation();
  const ink = hasText ? "#09090B" : "#FFFFFF";
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityState={{ selected: hasText }}
      accessibilityLabel={hasText ? t("altText.edit") : t("altText.add")}
      className={`dark-surface ${className ?? ""}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: hasText ? "#FFFFFF" : "rgba(255,255,255,0.3)",
        backgroundColor: hasText ? "#FFFFFF" : "rgba(0,0,0,0.7)",
        ...(hasText ? { shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 3 } : null),
      }}
    >
      {hasText && <Icon name="Check" size={11} color={ink} strokeWidth={3} />}
      <Text style={{ color: ink, fontSize: 11, fontWeight: "800", letterSpacing: 0.5 }}>
        {t("altText.badge")}
      </Text>
    </TouchableOpacity>
  );
}

interface AltTextSheetProps {
  visible: boolean;
  onClose: () => void;
  kind: "image" | "video";
  previewUri?: string;
  initial?: string;
  onSave: (text: string) => void;
}

/** Writing one description. Saving an empty box clears it. */
export default function AltTextSheet({ visible, onClose, kind, previewUri, initial, onSave }: AltTextSheetProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial ?? "");
  const { field, onRise, autoFocus } = useRiseFocus();
  useEffect(() => { if (visible) setDraft(initial ?? ""); }, [visible, initial]);

  return (
    <GlassModal visible={visible} onClose={onClose} onRise={onRise} presentation="bottom">
      <View className="px-5 pt-4 pb-6">
        <Text className="text-white text-[17px] font-bold">
          {kind === "video" ? t("altText.titleVideo") : t("altText.titleImage")}
        </Text>
        {kind === "image" && previewUri ? (
          <Image source={{ uri: previewUri }} style={{ width: "100%", height: 140, borderRadius: 12, marginTop: 12 }} resizeMode="contain" />
        ) : null}
        <TextInput
          ref={field}
          value={draft}
          onChangeText={setDraft}
          maxLength={ALT_TEXT_MAX}
          multiline
          autoFocus={autoFocus}
          placeholder={t("altText.placeholder")}
          placeholderTextColor="rgba(255,255,255,0.4)"
          className="mt-3 rounded-[12px] border border-white/15 bg-white/5 p-3 text-white text-sm"
          accessibilityLabel={kind === "video" ? t("altText.titleVideo") : t("altText.titleImage")}
          accessibilityHint={t("altText.help")}
          style={{ minHeight: 112, maxHeight: 200, textAlignVertical: "top", lineHeight: 20 }}
        />
        {draft.length >= ALT_TEXT_MAX * 0.8 ? (
          <CharCount className="text-theme-neutrals-400 text-xs mt-1.5 text-right" length={draft.length} max={ALT_TEXT_MAX} />
        ) : null}
        <View className="flex-row mt-3" style={{ gap: 8 }}>
          <KitButton variant="quiet" label={t("common.cancel")} onPress={onClose} style={{ flex: 1 }} />
          <KitButton label={t("common.save")} onPress={() => { onSave(draft.slice(0, ALT_TEXT_MAX).trim()); onClose(); }} style={{ flex: 1 }} />
        </View>
      </View>
    </GlassModal>
  );
}
