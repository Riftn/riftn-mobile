import React, { memo, useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { getAvatarUrl } from "../../libs";
import { formatCount } from "../../libs/format-count";
import { formatCommentTime } from "../../libs/comment-time";
import { asReaction, reactionMeta } from "../../libs/reactions";
import { personName } from "../../libs/person-name";
import type { PostActivityLine as Line } from "../../services/post-activity.service";

/** What the person did, in the words a live chat line uses. */
export function usePostActivityText() {
  const { t } = useTranslation();
  return useCallback((line: Line): string => {
    if (line.type === "repost") return t("postActivity.reposted", { defaultValue: "reposted this" });
    if (line.type === "report") return t("postActivity.reported", { defaultValue: "Someone reported this post" });
    const reaction = asReaction(line.reaction) ?? "like";
    const weight = Math.max(1, Math.round(line.weight ?? 1));
    if (reaction === "like") {
      return weight > 1
        ? t("postActivity.leftLikes", { defaultValue: "left {{amount}} likes", amount: formatCount(weight) })
        : t("postActivity.liked", { defaultValue: "liked this" });
    }
    const emoji = reactionMeta(reaction).emoji;
    return weight > 1
      ? t("postActivity.reactedWeighted", { defaultValue: "reacted {{emoji}} x{{amount}}", emoji, amount: formatCount(weight) })
      : t("postActivity.reacted", { defaultValue: "reacted {{emoji}}", emoji });
  }, [t]);
}

const MUTED = "#A1A1AA";
const FAINT = "#8B8D90";

/**
 * One line of post activity between the comments, drawn like a live chat
 * line: small face, bold name, then what they did in muted ink. A report has
 * no name and no face, only a flag, so the reporter stays anonymous.
 */
function PostActivityLineBase({ line, onUserPress }: { line: Line; onUserPress?: (id: string) => void }) {
  const { t } = useTranslation();
  const text = usePostActivityText()(line);
  const when = formatCommentTime(line.at, t);
  const slot = { width: 32, alignItems: "center" as const, flexShrink: 0 };
  if (line.type === "report") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 }}>
        <View style={slot}><Icon name="Flag" size={14} color={FAINT} /></View>
        <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: MUTED }}>{text}</Text>
        <Text style={{ fontSize: 12, lineHeight: 18, color: FAINT }}>{when}</Text>
      </View>
    );
  }
  const who = personName({ displayName: line.displayName, username: line.username });
  const face = line.avatarImageUrl ? getAvatarUrl(line.avatarImageUrl) : undefined;
  const open = onUserPress && (line.address || line.username) ? () => onUserPress(String(line.address || line.username)) : undefined;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 }}>
      <View style={slot}><Avatar uri={face} size={24} name={who} onPress={open} /></View>
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: MUTED }} numberOfLines={1}>
        <Text style={{ fontWeight: "600", color: "#F9FBFF" }} onPress={open}>{who}</Text>
        {"  "}{text}
      </Text>
      <Text style={{ fontSize: 12, lineHeight: 18, color: FAINT }}>{when}</Text>
    </View>
  );
}

export const PostActivityLine = memo(PostActivityLineBase);
