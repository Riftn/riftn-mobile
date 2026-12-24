/**
 * The newest chat line, kept small at the foot of the picture while the live
 * screen is cleared. One line, never a tap target: the tap under it still
 * brings the controls back. The web viewer's LiveClearedLine draws the same.
 */
import React, { memo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StreamActivityType } from "../../services/enums/livestream.enum";
import { usePersonName } from "../../hooks/usePersonName";
import { stripBold } from "../../libs/bold-markup";
import { expandEmojiTokens } from "../common/EmojiText";
import { TEXT_SHADOW } from "../common/ViewerChrome";
import { colorForUser, type ChatActivity } from "./LiveViewerChat";

/** The newest thing somebody said; joins and gifts are not chat. */
export function newestSpokenLine<T extends { status: ChatActivity["status"] }>(activities: T[]): T | null {
  for (let i = activities.length - 1; i >= 0; i--) {
    if (activities[i].status === StreamActivityType.MESSAGE) return activities[i];
  }
  return null;
}

function LiveClearedLine({ line }: { line: ChatActivity }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const name = usePersonName(
    line.user?.address || line.address,
    { displayName: line.user?.displayName, username: line.user?.username || line.meta?.username },
    t("copy.04f8996da763", { defaultValue: "user" }),
  );
  const words = line.meta?.gifUrl ? "GIF" : stripBold(line.meta?.content || "").trim();
  if (!words) return null;
  return (
    <View
      pointerEvents="none"
      testID="live-cleared-line"
      style={{ position: "absolute", left: Math.max(insets.left, 12), right: Math.max(insets.right, 12) + 52, bottom: Math.max(insets.bottom + 8, 16) }}
    >
      <Text numberOfLines={1} style={{ ...TEXT_SHADOW, color: "#FFFFFF", fontSize: 13, lineHeight: 20 }}>
        <Text style={{ color: colorForUser(name), fontWeight: "600" }}>{name}</Text>{" "}
        {expandEmojiTokens(words)}
      </Text>
    </View>
  );
}

export default memo(LiveClearedLine);
