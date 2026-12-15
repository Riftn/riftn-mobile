import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import SmartImage from "../common/SmartImage";

export type Target = { sender?: string | null; text?: string | null; image?: string };

export default function ReplyTarget({ sender, text, image, close }: Target & { close: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}>
      {image ? <SmartImage source={{ uri: image }} recyclingKey={image} style={{ width: 44, height: 44, borderRadius: 10 }} contentFit="cover" /> : null}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} className="text-theme-neutrals-100 font-semibold">{sender || t("dm.user")}</Text>
        <Text numberOfLines={1} className="text-theme-neutrals-400">{text?.trim() || t("dm.mediaEmoji")}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Text className="text-theme-neutrals-100 text-xl">×</Text>
      </TouchableOpacity>
    </View>
  );
}

export function MoreActions({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
        style={{ minHeight: 44, justifyContent: "center", alignItems: "center" }}>
        <Text className="text-theme-neutrals-100">{t("communities.pinnedMore")}</Text>
      </TouchableOpacity>
      {expanded && children}
    </>
  );
}
