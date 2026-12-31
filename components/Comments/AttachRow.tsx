import React from "react";
import { Pressable, Text } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import Icon from "../ui/Icon";
import type { ChatAttachOption } from "../DM/ChatAttachSheet";
import { MOTION } from "../../theme/motion";

const COME = FadeIn.duration(MOTION.quick);
const GO = FadeOut.duration(MOTION.quick);

/**
 * What the paperclip adds, in one row over the typing box. The comments are a
 * drawer already: a second sheet on top of it hid the thread and the box, and
 * sent the keyboard away first.
 */
export default function AttachRow({ options, onDone }: { options: ChatAttachOption[]; onDone: () => void }) {
  return (
    <Animated.View entering={COME} exiting={GO} testID="comment-attach-row" style={{ flexDirection: "row", paddingHorizontal: 8, paddingTop: 6 }}>
      {options.map((option) => (
        <Pressable
          key={option.key}
          onPress={() => { onDone(); option.onPress(); }}
          accessibilityRole="button"
          accessibilityLabel={option.label}
          style={({ pressed }) => ({ flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 5, opacity: pressed ? 0.6 : 1 })}
        >
          <Icon name={option.icon} size={20} color="#D4D4D8" />
          <Text numberOfLines={1} style={{ fontSize: 11, color: "#A6A9AC" }}>{option.label}</Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}
