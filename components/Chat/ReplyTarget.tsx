import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import { cdnImage } from "../../libs/cdnImage";

export type Target = { sender?: string | null; text?: string | null; image?: string };

export default function ReplyTarget({ sender, text, image, close }: Target & { close: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}>
      {image ? <SmartImage source={{ uri: cdnImage(image, { width: 44 }) }} recyclingKey={image} style={{ width: 44, height: 44, borderRadius: 10 }} contentFit="cover" /> : null}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: "#F4F4F5", fontWeight: "600" }}>{sender || t("dm.user")}</Text>
        <Text numberOfLines={1} style={{ color: "rgba(244,244,245,0.7)" }}>{text?.trim() || t("dm.mediaEmoji")}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={close}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Icon name="X" size={18} color="#F4F4F5" />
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
