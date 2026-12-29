import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { COMPOSER } from "./composerLayout";

const tool = { width: 36, height: 36, alignItems: "center", justifyContent: "center" } as const;

/**
 * The empty typing box, standing in until the comments have mounted: the
 * drawer came up without it on a slow phone, and it popped in a second later.
 * Same measures as the box in CommentSection at rest.
 */
export default function ComposerSeat({ placeholder }: { placeholder?: string }) {
  const { t } = useTranslation();
  const { isMinimal } = useAppTheme();
  return (
    <View testID="comment-box-seat" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ padding: COMPOSER.gutter }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: COMPOSER.control + 4,
          paddingLeft: 12,
          paddingRight: 4,
          borderRadius: COMPOSER.radius,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.10)",
          backgroundColor: isMinimal ? "transparent" : "rgba(255,255,255,0.07)",
        }}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, lineHeight: 20, color: "#6F7174" }}>{placeholder ?? t("comments.inputPlaceholder")}</Text>
        <View style={tool}><Icon name="Paperclip" size={20} color="#8B8D90" /></View>
        <View style={tool}><Icon name="Mic" size={20} color="#8B8D90" /></View>
      </View>
    </View>
  );
}
