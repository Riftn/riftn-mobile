import React from "react";
import { Text, View } from "react-native";
import Icon from "../ui/Icon";
import { communityMuteText } from "../../libs/chat-refusal";

/**
 * Takes the composer's place in Public Chat while the community has someone
 * muted: one of their lines got enough downvotes to be hidden.
 */
export default function CommunityMuteNotice({ until }: { until: number }) {
  return (
    <View className="border-t border-white/25 px-3 py-3" accessibilityLiveRegion="polite" testID="community-mute">
      <View
        className="flex-row items-start rounded-xl px-3 py-2.5"
        style={{ borderRadius: 12, backgroundColor: "rgba(244,244,245,0.06)", borderWidth: 1, borderColor: "rgba(244,244,245,0.10)" }}
      >
        <Icon name="ThumbsDown" size={16} color="#A1A1AA" />
        <Text className="text-white/80 text-sm ml-2 flex-1" style={{ lineHeight: 19 }}>
          {communityMuteText({ until })}
        </Text>
      </View>
    </View>
  );
}
