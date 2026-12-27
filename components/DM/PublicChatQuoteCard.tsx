/**
 * A Public Chat line forwarded into a DM: the writer, their words and first
 * photo, and a "From Public Chat" tag that opens the original line. Twin of
 * riftn-web PublicChatQuoteCard.
 */
import React from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import Avatar from "../common/Avatar";
import SmartImage from "../common/SmartImage";
import LinkedText from "../common/LinkedText";
import Icon from "../ui/Icon";
import { getAvatarUrl } from "../../libs/misc";
import { openChatMention } from "../../libs/openChatMention";
import type { DmPublicQuote } from "../../services/dm/dm.types";
import { personName } from "../../libs/person-name";

export function readPublicQuote(from: unknown): DmPublicQuote | null {
  if (!from || typeof from !== "object") return null;
  const f = from as Record<string, unknown>;
  if (f.source !== "public-chat" || typeof f.liveMessageId !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const media = str(f.mediaUrl);
  return {
    source: "public-chat",
    liveMessageId: f.liveMessageId,
    room: str(f.room) ?? "global",
    authorAddress: str(f.authorAddress) ?? "",
    authorName: str(f.authorName),
    authorUsername: str(f.authorUsername),
    authorAvatar: str(f.authorAvatar),
    mediaUrl: media && /^https:\/\//.test(media) ? media : null,
    at: str(f.at),
  };
}

export default function PublicChatQuoteCard({ quote, text, isMine, onLongPress, fontSize = 15 }: {
  quote: DmPublicQuote;
  text: string;
  isMine: boolean;
  onLongPress?: () => void;
  fontSize?: number;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { width: screenW } = useWindowDimensions();
  const name = personName({ name: quote.authorName, username: quote.authorUsername });
  const placeholder = text === "Photo" || text === "GIF";
  const ink = isMine ? "text-white" : "text-theme-neutrals-100";
  return (
    <View testID="public-quote" style={{ width: Math.min(260, Math.round(screenW * 0.62)), maxWidth: "100%", gap: 8 }} className="px-3 pt-2.5">
      <View className="flex-row items-center" style={{ gap: 8 }}>
        <Avatar uri={quote.authorAvatar ? getAvatarUrl(quote.authorAvatar, 20) : undefined} size={20} name={name} />
        <Text numberOfLines={1} className={`flex-shrink text-[13px] font-semibold ${ink}`}>{name}</Text>
      </View>
      <View style={{ borderLeftWidth: 2, borderLeftColor: isMine ? "hsla(0, 0%, 100%, 0.25)" : "rgba(255,255,255,0.25)", paddingLeft: 10 }}>
        {!!quote.mediaUrl && (
          <SmartImage
            source={{ uri: quote.mediaUrl }}
            recyclingKey={quote.mediaUrl}
            style={{ width: "100%", height: 150, borderRadius: 8, marginBottom: text && !placeholder ? 6 : 0 }}
            contentFit="cover"
          />
        )}
        {!!text && !(placeholder && quote.mediaUrl) && (
          <LinkedText text={text} onLongPress={onLongPress} className={`text-[15px] ${ink}`} fontSize={fontSize} />
        )}
      </View>
      <Pressable
        testID="public-quote-open"
        onPress={() => openChatMention(navigation.navigate, { mentionContext: "public_chat", chatMessageId: quote.liveMessageId, roomId: quote.room })}
        onLongPress={onLongPress}
        hitSlop={6}
        style={({ pressed }) => ({ alignSelf: "flex-start", opacity: pressed ? 0.85 : 1 })}
      >
        <View style={{ height: 28, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, borderRadius: 8, backgroundColor: isMine ? "hsla(0, 0%, 100%, 0.08)" : "rgba(255,255,255,0.08)" }}>
          <Icon name="MessageCircle" size={14} color={isMine ? "hsla(0, 0%, 100%, 0.8)" : "#A6A9AC"} />
          <Text className={`text-[12px] font-medium ${isMine ? "text-white/80" : "text-theme-neutrals-300"}`}>
            {t("publicQuote.from", { defaultValue: "From public chat" })}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}
