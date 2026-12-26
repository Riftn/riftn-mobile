import React, { memo, useRef } from "react";
import { Pressable, Text } from "react-native";
import Animated, { SlideInLeft } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import { StreamActivityType } from "../../services/enums/livestream.enum";
import type { ChatActivity } from "./LiveViewerChat";

const INK = "hsla(0,0%,100%,1)";

/** Lines other people said after `last`, the newest one when the chat was put away. */
export function saidSince(activities: ChatActivity[], last: ChatActivity | undefined, me?: string): number {
  const from = last ? activities.findIndex((a) => a === last || (!!a.id && a.id === last.id)) + 1 : 0;
  return activities.slice(from).filter((a) =>
    a.status === StreamActivityType.MESSAGE && (!me || String(a.user?.address || a.address || "").toLowerCase() !== me)).length;
}

/** The live's chat is swiped away: a tab on the left edge brings it back, with what was said since. */
export const LiveChatAwayTab = memo(function LiveChatAwayTab({ activities, me, onOpen }: { activities: ChatActivity[]; me?: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const last = useRef(activities[activities.length - 1]);
  const said = saidSince(activities, last.current, me);
  const label = t("liveViewer.showChat");
  return (
    <Animated.View entering={SlideInLeft.duration(220)} style={{ position: "absolute", left: 0, bottom: 8 }}>
      <Pressable
        testID="live-chat-tab"
        accessibilityRole="button"
        accessibilityLabel={said ? `${label}, ${formatCount(said)}` : label}
        onPress={onOpen}
        style={{ height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 14, paddingRight: 12, borderTopRightRadius: 12, borderBottomRightRadius: 12, backgroundColor: "hsla(0,0%,0%,0.55)" }}
      >
        <Icon name="MessageSquare" size={18} color={INK} />
        {said > 0 ? <Text style={{ color: INK, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{formatCount(said)}</Text> : null}
      </Pressable>
    </Animated.View>
  );
});
