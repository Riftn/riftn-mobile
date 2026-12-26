import React, { memo } from "react";
import { View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { skeletonFill } from "../../libs/skeleton-fill";
import { CHAT_ROW_MIN_HEIGHT, CHAT_ROW_PHOTO, CHAT_ROW_RADIUS, ChatCard, useChatListSpacing } from "./ChatCard";

const NAME_W = ["38%", "27%", "46%", "31%"] as const;
const LINE_W = ["64%", "78%", "52%", "70%"] as const;

/**
 * Messages list while the chats load. Same box as ConversationItem (16px in,
 * 52px photo, 21px name line, 19px preview line, the row's own hairline) so
 * nothing moves when the chats land. Plain still blocks: no pulse.
 */
function ChatListSkeletonComponent({ count = 8 }: { count?: number }) {
  const look = useAppTheme();
  const { gap } = useChatListSpacing();
  const fill = skeletonFill(look);
  const soft = skeletonFill(look, "panel");
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="chat-list-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <View key={index} style={{ marginTop: gap }}>
          <ChatCard unread={false}>
            <View className="flex-row items-center gap-3 px-4 py-2.5" style={{ minHeight: CHAT_ROW_MIN_HEIGHT }}>
              <View style={{ width: CHAT_ROW_PHOTO, height: CHAT_ROW_PHOTO, borderRadius: CHAT_ROW_RADIUS, backgroundColor: soft }} />
              <View className="flex-1">
                <View className="flex-row items-center" style={{ height: 21 }}>
                  <View style={{ height: 13, width: NAME_W[index % NAME_W.length], backgroundColor: fill, borderRadius: 5 }} />
                  <View style={{ marginLeft: "auto", height: 10, width: 28, backgroundColor: soft, borderRadius: 4 }} />
                </View>
                <View className="flex-row items-center mt-0.5" style={{ height: 19 }}>
                  <View style={{ height: 11, width: LINE_W[index % LINE_W.length], backgroundColor: soft, borderRadius: 4 }} />
                </View>
              </View>
            </View>
          </ChatCard>
        </View>
      ))}
    </View>
  );
}

export const ChatListSkeleton = memo(ChatListSkeletonComponent);
