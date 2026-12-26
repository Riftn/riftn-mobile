import React, { memo } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import SkeletonBlock from "../Feed/SkeletonBlock";

/** Newest first, as the chat fills from the message box up. */
const BUBBLES = [
  { mine: true, width: "46%", height: 40 },
  { mine: false, width: "62%", height: 60 },
  { mine: false, width: "38%", height: 40 },
  { mine: true, width: "58%", height: 60 },
  { mine: false, width: "50%", height: 40 },
  { mine: true, width: "34%", height: 40 },
] as const;

/** A chat's messages while they load: plain still bubbles where the real ones land. */
function ChatBubblesSkeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      testID="chat-bubbles-skeleton"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.stack, style]}
    >
      {BUBBLES.map((bubble, i) => (
        <SkeletonBlock
          key={i}
          style={{ width: bubble.width, height: bubble.height, borderRadius: 12, alignSelf: bubble.mine ? "flex-end" : "flex-start" }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { flexDirection: "column-reverse", overflow: "hidden", paddingHorizontal: 12, gap: 8 },
});

export default memo(ChatBubblesSkeleton);
