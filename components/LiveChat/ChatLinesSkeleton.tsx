import React, { memo } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { avatarRadius } from "../../libs/avatar-shape";
import SkeletonBlock from "../Feed/SkeletonBlock";

const NAME_W = [92, 64, 118, 78];
const LINE_W = ["58%", "82%", "44%", "70%"] as const;
const AVATAR = 36;

/**
 * A room's lines while they load: Public Chat, a group. Boxed like
 * LiveChatMessage (16 across, 8 down, 36 photo, 20 name line, 21 text line)
 * and stacked from the newest line up, where the real lines land. The page
 * shell, joining and finding the opening line all show this one picture.
 * Plain still blocks: no pulse, so handing over never restarts anything.
 */
function ChatLinesSkeletonComponent({ count = 14, style }: { count?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      testID="chat-lines-skeleton"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { flexDirection: "column-reverse", overflow: "hidden", paddingBottom: 8 }, style]}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexShrink: 0, flexDirection: "row", paddingHorizontal: 16, paddingVertical: 8 }}>
          <SkeletonBlock style={{ width: AVATAR, height: AVATAR, borderRadius: avatarRadius(AVATAR) }} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <SkeletonBlock style={{ width: NAME_W[i % 4], height: 12, marginTop: 4, marginBottom: 6 }} />
            <SkeletonBlock style={{ width: LINE_W[i % 4], height: 12, marginTop: 4, marginBottom: 5 }} />
            {i % 3 === 1 ? <SkeletonBlock style={{ width: "38%", height: 12, marginTop: 4, marginBottom: 5 }} /> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export const ChatLinesSkeleton = memo(ChatLinesSkeletonComponent);
