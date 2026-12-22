import React from "react";
import { Text } from "react-native";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { chatMentionSpans } from "../../libs/community-mentions";
import { applyBold } from "../../libs/bold-markup";
import { tokenizeChatText } from "../../libs/chat-links";
import { openExternalLink } from "../../libs/links.utils";

// `me@example.com` matches the link pattern; an address is not a web page.
const looksLikeEmail = (value: string) => !/^https?:\/\//i.test(value) && /^[^/]*@/.test(value);

/** A bio with its @handles and web addresses tappable, as on web. */
export default function ProfileBio({ text, centered, compact, numberOfLines }: { text: string; centered?: boolean; compact?: boolean; numberOfLines?: number }) {
  const { showUserProfile } = useUserProfileSheet();
  const parts: React.ReactNode[] = [];
  let key = 0;
  const pushMentions = (run: string) => {
    let offset = 0;
    for (const { start, end, username, broadcast } of chatMentionSpans(run)) {
      if (broadcast) continue;
      parts.push(run.slice(offset, start));
      parts.push(
        <Text
          key={`m${key++}`}
          accessibilityRole="link"
          style={{ textDecorationLine: "underline" }}
          onPress={event => { event.stopPropagation(); showUserProfile(username); }}
        >
          {run.slice(start, end)}
        </Text>
      );
      offset = end;
    }
    parts.push(run.slice(offset));
  };
  for (const token of tokenizeChatText(text)) {
    if (token.type !== "link" || looksLikeEmail(token.value)) { pushMentions(token.value); continue; }
    parts.push(
      <Text
        key={`l${key++}`}
        accessibilityRole="link"
        style={{ textDecorationLine: "underline" }}
        onPress={event => { event.stopPropagation(); void openExternalLink(token.url); }}
      >
        {token.value}
      </Text>
    );
  }
  return (
    <Text className="text-white/90" numberOfLines={numberOfLines} ellipsizeMode="tail"
      style={{ fontSize: compact ? 14 : 16, lineHeight: compact ? 20 : 24, textAlign: centered ? "center" : "auto" }}>
      {applyBold(parts)}
    </Text>
  );
}
