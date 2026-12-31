import { saveWithCare } from "../../libs/file-safety";
import { ReactionGlyph, RollingCount, useReactionHost } from "../ChatReactions/ReactionArrival";
import { CHAT_BUBBLE_HEX, PUBLIC_CHAT_BUBBLE_ID, useChatBubbleColor } from "../../libs/chat-bubble-color";
import { ASSISTANT_CHAT_COLOUR, personBubble, personChatColour, personNameColour, useMyChatColourPick } from "../../libs/chat-people-colours";
import { useChatColourMode } from "../DM/ChatColourModeSwitch";
import { useColourful } from "../DM/ColourfulChat";
import { formatClockTime } from "../../libs/date.util";
import { useAppPrefs, useChatTextScale } from "../../hooks/useAppPrefs";
import { Haptics } from "../../libs/haptics";
import { useTranslation as _useCopy } from 'react-i18next';
import ChatPetBadge from "../Pet/ChatPetBadge";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import env from "../../config/env";
import { isAllowedAttachment } from "../../libs/attachments";
import { Linking, View, Text, TouchableOpacity, Pressable } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { chatDoubleTapEmoji } from "../../libs/tap-reaction-layer";
import { chatDoubleTap, chatDoubleTapHaptic } from "../../libs/chat-double-tap";
import SmartImage from "../common/SmartImage";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withDelay,
} from "react-native-reanimated";
import Icon from "../ui/Icon";
import LiveChatLineActions from "./LiveChatLineActions";
import type { TranslateToggle } from "../ui/TranslateButton";
import { useTranslation } from "../../hooks/useTranslation";
import { useTranslation as useI18n } from "react-i18next";
import Avatar from "../common/Avatar";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { chatMentionSpans } from "../../libs/community-mentions";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { ASSISTANT_USERNAME, isAssistantAddress } from "../../libs/assistant";
import { resolveChatGif, gifCaption, gifBox } from "../../libs/chat-gif";
import { replyQuoteText } from "../../libs/livechat-cache";
import type { LiveChatMessageData, LiveChatUser } from "../../services/livechat.service";
import { measureMessageRow, type MessageLayout } from "../Chat/measureMessageRow";
import { FRAME_INSET } from "../ui/HoldSheet";
import VoiceNotePlayer from "../Comments/VoiceNotePlayer";
import LiveChatVideo from "./LiveChatVideo";
import GroupGiftCard from "../Communities/GroupGiftCard";
import ImageViewerModal from "../common/ImageViewerModal";
import { InlineEmoji, expandEmojiTokens } from "../common/EmojiText";
import { DehubLinkCards, MAX_CARDS_PER_MESSAGE } from "../common/DehubLinkCard";
import LinkPreviewCard from "../common/LinkPreviewCard";
import { renderLinkEmojis } from "../common/LinkEmoji";
import { createPostLinkRegex, safePostLinkUrl } from "../../libs/post-text-format";
import { openInApp } from "../../libs/links.utils";
import { findDehubLinks, stripDehubLinkMatches } from "../../libs/dehub-links";
import { stripBold } from "../../libs/bold-markup";
import { formatCount } from "../../libs/format-count";
import { useNavigation } from "@react-navigation/native";
import { ThemeIcon, useKitColors } from "../page/PageKit";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useAppTheme } from "../../context/ThemeContext";
import { personName } from "../../libs/person-name";
import NameBadge from "../common/NameBadge";
import { WhaleLight } from "../common/WhaleLight";
import { isWhale } from "../../libs/whale";

/** The name it was sent under, without the stamp storage puts in front. */
const attachmentName = (path: string) => (path.split("/").pop() ?? "").replace(/^\d+-[a-z0-9]+-/, "");

const formatTime = (iso: string): string => formatClockTime(new Date(iso));

/** Themes with a flat page; the rest draw a scene behind the chat, so a bubble there is deeper. */
const PLAIN_THEMES = new Set<string>(["system", "minimal", "scroller", "immersive"]);

interface LiveChatMessageProps {
  message: LiveChatMessageData;
  myAddress: string;
  isModerator: boolean;
  onSelectReaction?: (messageId: string, emoji: string) => void;
  /** Your own line: a reaction opens the list of who left it. */
  onShowReactors?: (messageId: string) => void;
  onAvatarPress?: (user: LiveChatUser) => void;
  onLongPress?: (msg: LiveChatMessageData, layout: MessageLayout, translate?: TranslateToggle) => void;
  onReplyPress?: (messageId: string) => void;
  highlighted?: boolean;
  /** Public Chat: downvote this line, or take the downvote back. Never set on your own line. */
  onDownvote?: (messageId: string) => void;
  /** Reply from the row under the line. */
  onReply?: (msg: LiveChatMessageData) => void;
  /** Public Chat: tip whoever wrote this line. Never offered on your own line. */
  onTip?: (msg: LiveChatMessageData) => void;
  /** Lines are being picked: the row under the line steps aside. */
  picking?: boolean;
}

const REACTION_EMOJIS = ["🔥", "❤️", "😂", "👀", "💯", "🙌"];

/**
 * Linked words (`[label](https://…)`) read as their label, tappable, like web
 * Public Chat. Shared X posts use them for X handles, so an @handle from X opens
 * X instead of whoever holds that name on Riftn.
 */
const renderLinkedWords = (text: string, onHold?: () => void): React.ReactNode[] => {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(createPostLinkRegex())) {
    const url = safePostLinkUrl(m[2]);
    if (!url) continue;
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(
      <Text
        key={`word-link-${m.index}`}
        accessibilityRole="link"
        style={{ color: "#fff", fontWeight: "600", textDecorationLine: "underline" }}
        onPress={(event) => { event.stopPropagation(); openInApp(url); }}
        onLongPress={onHold}
      >
        {m[1]}
      </Text>
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

const renderLinkedText = (text: string, openProfile: (username: string) => void, onHold?: () => void, fontSize = 15) => {
  // Links read as a tappable 🔗 like web Public Chat; the card below says where it goes.
  const parts = renderLinkedWords(text, onHold).flatMap((part, index) => typeof part === "string"
    ? renderLinkEmojis(part, { onLongPress: onHold, textLinkStyle: { color: "#D4D4D8" }, keyPrefix: `link-${index}` })
    : [part]);
  const linked = parts.flatMap((part, partIndex): React.ReactNode[] => {
    if (typeof part !== "string") return [part];
    const nodes: React.ReactNode[] = [];
    let offset = 0;
    for (const { start, end, username, broadcast } of chatMentionSpans(part)) {
      if (broadcast) continue;
      if (start > offset) nodes.push(part.slice(offset, start));
      nodes.push(
        <Text
          key={`mention-${partIndex}-${start}`}
          accessibilityRole="link"
          style={{ color: "#fff", fontWeight: "600", textDecorationLine: "underline" }}
          onPress={(event) => { event.stopPropagation(); openProfile(username); }}
          onLongPress={onHold}
        >
          {part.slice(start, end)}
        </Text>
      );
      offset = end;
    }
    if (offset < part.length) nodes.push(part.slice(offset));
    return nodes;
  });
  return expandEmojiTokens(linked, { fontSize });
};

/**
 * Public Chat: "Moved to debate" under a line a moderator moved, opening the
 * debate. A kit chip, fill on an inner View so the press repaint keeps it.
 */
function MovedToDebateChip({ debate, textScale }: { debate: { id: string; title: string }; textScale: number }) {
  const { t } = useI18n();
  const c = useKitColors();
  // System Light already holds chip ink at the darkest grey that still reads; fading it drops the topic under 7:1.
  const { isLight } = useAppTheme();
  const navigation = useNavigation<any>();
  const label = t("publicChat.movedToDebate");
  return (
    <Pressable
      onPress={() => navigation.navigate(ScreenNames.Debates, { debate: debate.id })}
      accessibilityRole="link"
      accessibilityLabel={debate.title ? `${label}: ${debate.title}` : label}
      hitSlop={{ top: 7, bottom: 7 }}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, alignSelf: "flex-start", maxWidth: "100%", marginTop: 4 })}
    >
      <View style={{
        flexDirection: "row", alignItems: "center", gap: 6, minHeight: 30, paddingHorizontal: 10, borderRadius: 10,
        backgroundColor: c.chipBg, ...(c.isMinimal ? { borderWidth: 1, borderColor: c.hairline } : null),
      }}>
        <ThemeIcon icon="debates" size={16} style={{ flexShrink: 0 }} />
        <Text numberOfLines={1} style={{ flexShrink: 0, fontSize: 12 * textScale, fontWeight: "600", color: c.chipInk }}>{label}</Text>
        {debate.title ? (
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12 * textScale, color: c.chipInk, opacity: isLight ? 1 : 0.8 }}>{debate.title}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const LiveChatMessage: React.FC<LiveChatMessageProps> = ({
  message,
  myAddress,
  isModerator,
  onSelectReaction,
  onShowReactors,
  onAvatarPress,
  onLongPress,
  onReplyPress,
  highlighted = false,
  onReply,
  onTip,
  picking = false,
}) => {
  const { t: _copy } = _useCopy();
  const replyTargetId = message.replyTo?._id || message.replyTo?.id;
  const { showUserProfile } = useUserProfileSheet();
  const { t } = useI18n();
  // Reader's chat text size (Settings → Appearance), on top of the phone's own font size.
  const textScale = useChatTextScale();
  const nameSize = 14 * textScale, nameLine = Math.round(20 * textScale), bodySize = 15 * textScale;
  const sender = message.sender;
  // Both sides can be empty — a signed-out reader has no address, and a
  // message can arrive with no author — and empty must not match empty.
  const isMe = !!myAddress && message.senderAddress?.toLowerCase() === myAddress;
  // Your own lines on a bubble: Settings → Appearance, or a bubble colour you
  // picked (this chat's, else the one for every chat in Messages) paints it.
  const bubbleColor = useChatBubbleColor(isMe ? PUBLIC_CHAT_BUBBLE_ID : null);
  const bubbleHex = bubbleColor ? CHAT_BUBBLE_HEX[bubbleColor] : null;
  const ownBubblePref = useAppPrefs().chatOwnBubble;
  const colourMode = useChatColourMode();
  const inBubble = colourMode === "bubbles";
  const ownBubble = isMe && !inBubble && (ownBubblePref || !!bubbleHex);
  const isSystem = message.messageType === "system";
  // The @assistant bot posts as a real account, so its reply arrives here like
  // any other message — it wears the gold badge and an AI tag.
  const isAssistant = isAssistantAddress(message.senderAddress);
  // Everyone in a colour of their own (libs/chat-people-colours): the name, or the whole line.
  const colourful = useColourful();
  const { isLight, theme } = useAppTheme();
  const myColour = useMyChatColourPick();
  const person = isAssistant
    ? ASSISTANT_CHAT_COLOUR
    : personChatColour(message.senderAddress, sender?.chatColor, isMe ? { pick: myColour, onDevice: bubbleColor } : null);
  const scene = isLight ? "light" : colourful ? "colourful" : PLAIN_THEMES.has(theme) ? "dark" : "picture";
  const bubble = inBubble ? personBubble(person, scene) : null;
  const nameColour = colourMode === "names" ? personNameColour(person, scene) : null;
  const avatarUrl = getAvatarUrl(sender?.avatarUrl || "");
  const displayName = isAssistant
    ? ASSISTANT_USERNAME
    : personName(sender, t("liveChat.anon"));
  const badgeImg = getBadgeUrlFor(isAssistant ? { username: ASSISTANT_USERNAME } : sender);
  const isMod = sender?.isModerator && !isAssistant;

  const containerRef = useRef<View>(null);

  // Highlight animation using reanimated
  const highlightOpacity = useSharedValue(0);

  useEffect(() => {
    if (highlighted) {
      // One soft glow that holds, then fades: no blinking.
      highlightOpacity.value = withSequence(
        withTiming(1, { duration: 220 }),
        withDelay(1500, withTiming(0, { duration: 700 })),
      );
    } else {
      highlightOpacity.value = 0;
    }
  }, [highlighted, highlightOpacity]);

  const highlightStyle = useAnimatedStyle(() => ({
    opacity: highlightOpacity.value,
  }));

  const handleAvatar = useCallback(
    () => sender && onAvatarPress?.(sender),
    [onAvatarPress, sender]
  );

  // Web posts a GIF with its URL as the message body; mobile posts a `gif`
  // object and no body at all. Resolve both, then keep that URL out of the text
  // branch below — left there it renders as a tappable link, not a picture.
  const gif = useMemo(() => resolveChatGif(message), [message]);
  const giftId = message.giftId;
  const bodyText = useMemo(() => (giftId ? "" : gifCaption(message, gif)), [giftId, message, gif]);
  // Whatever we drew as the GIF must not be drawn a second time as an
  // attachment: web mirrors the same URL into `media`.
  const attachments = useMemo(
    () => (message.media || []).filter((m) => !!m?.url && m.url !== gif?.url),
    [message.media, gif],
  );

  // A tapped photo opens full screen, with Download, over the live player.
  const [viewing, setViewing] = useState<string[] | null>(null);

  // Links to our own things (a community, a request, a page, a post) show as
  // cards under the line, and the text drops the URL the card stands for.
  const dehubLinks = useMemo(() => findDehubLinks(bodyText).slice(0, MAX_CARDS_PER_MESSAGE), [bodyText]);
  const shownBody = useMemo(() => stripDehubLinkMatches(bodyText, dehubLinks).trim(), [bodyText, dehubLinks]);

  const translationTexts = useMemo(() => ({ content: bodyText }), [bodyText]);
  const { isTranslated, translatedTexts, handleTranslate, handleShowOriginal, shouldShow: showTranslate } =
    useTranslation(translationTexts, (message as any).detectedLanguage, 'chat', true);

  const handleLongPress = useCallback(() => {
    // A light tick the moment the hold lands, so it reads as caught before the sheet arrives.
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const translate = showTranslate && !!bodyText
      ? { isTranslated, toggle: isTranslated ? handleShowOriginal : handleTranslate }
      : undefined;
    if (onLongPress) measureMessageRow(containerRef, layout => onLongPress(message, layout, translate));
  }, [onLongPress, message, showTranslate, bodyText, isTranslated, handleTranslate, handleShowOriginal]);

  useReactionHost(message._id);
  // Double tap someone else's line: the reaction picked in Settings >
  // Appearance (the heart by default). Hold still opens the full picker.
  const canDoubleTap = !isMe && !!myAddress && !!onSelectReaction && !isSystem && !message.isDeleted;
  const reactions = message.reactions;
  const doubleTap = useMemo(() => chatDoubleTap(canDoubleTap, () => {
      const emoji = chatDoubleTapEmoji(REACTION_EMOJIS);
      // Only adds: a second double tap never takes the reaction back.
      if (reactions?.[emoji]?.some((a) => a?.toLowerCase() === myAddress)) return;
      chatDoubleTapHaptic();
      onSelectReaction?.(message._id, emoji);
    }), [canDoubleTap, reactions, myAddress, onSelectReaction, message._id]);
  // Reactions display
  const reactionEntries = useMemo(() => {
    if (!message.reactions) return [];
    return Object.entries(message.reactions).filter(([, addrs]) => addrs.length > 0);
  }, [message.reactions]);

  // System messages
  if (isSystem) {
    return (
      <View className="items-center py-2 px-6">
        <View className="bg-white/5 rounded-full px-4 py-1.5">
          <Text className="text-white/50 text-xs text-center">{message.content}</Text>
        </View>
      </View>
    );
  }

  return (
    <GestureDetector gesture={doubleTap}>
    <View collapsable={false}>
    <Pressable
      ref={containerRef}
      collapsable={false}
      onLongPress={handleLongPress}
      delayLongPress={350}
      className="flex-row px-4 py-2"
      style={{ opacity: message.isDeleted ? 0.4 : 1 }}
    >
      {ownBubble ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute", top: 2, bottom: 2, left: FRAME_INSET, right: FRAME_INSET, borderRadius: 18,
            borderWidth: 1,
            // A tint of the picked colour, so the theme's own text stays readable on light and dark.
            borderColor: bubbleHex ? `${bubbleHex}99` : "rgba(244,244,245,0.10)",
            backgroundColor: bubbleHex ? `${bubbleHex}4D` : "rgba(244,244,245,0.08)",
          }}
        />
      ) : null}
      {highlighted ? (
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(255,255,255, 0.12)",
              borderRadius: 10,
            },
            highlightStyle,
          ]}
          pointerEvents="none"
        />
      ) : null}

      <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handleAvatar} onLongPress={handleLongPress} delayLongPress={350} activeOpacity={0.7}>
        <Avatar uri={avatarUrl} size={36} name={displayName} />
      </TouchableOpacity>

      <View
        className={bubble ? "ml-2.5" : "flex-1 ml-2.5"}
        style={bubble ? {
          flexShrink: 1, minWidth: 0, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingTop: 7, paddingBottom: 8,
          backgroundColor: bubble.fill, borderColor: bubble.ring,
        } : undefined}
      >
        <View className="flex-row items-baseline gap-1.5 mb-0.5 flex-wrap">
          {/* A touch more air before the badge than elsewhere: at chat size it read as stuck to the last letter. */}
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: nameLine, flexShrink: 1, minWidth: 0 }}>
            <Text
              className={`font-bold text-white`}
              style={{
                fontSize: nameSize, lineHeight: nameLine, includeFontPadding: false, flexShrink: 1,
                ...(nameColour ? { color: nameColour } : null),
                ...(nameColour && scene === "picture" ? { textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } } : null),
              }}
              numberOfLines={1}
            >
              {displayName}
            </Text>
            {!isAssistant && isWhale(sender) ? <WhaleLight name={displayName} className="font-bold" style={{ fontSize: nameSize, lineHeight: nameLine, includeFontPadding: false }} /> : null}
            <NameBadge address={message.senderAddress} badge={badgeImg} size={nameSize} lineHeight={nameLine} gap={5} />
            {!isAssistant ? <ChatPetBadge address={message.senderAddress} fontSize={nameSize} lineHeight={nameLine} /> : null}
          </View>
          {message.isPinned && (
            <View className="flex-row items-center gap-0.5">
              <Icon name="Pin" size={9} color="#D4D4D8" />
              <Text className="text-theme-neutrals-400 text-[11px]">{t("liveChat.pinned")}</Text>
            </View>
          )}
          {isAssistant && (
            <View>
              <Text className="text-theme-neutrals-400 text-[11px]">AI</Text>
            </View>
          )}
          {isMod && (
            <View>
              <Text className="text-theme-neutrals-400 text-[11px]">{_copy("copy.a4d1abed0b2b", { defaultValue: "MOD" })}</Text>
            </View>
          )}
          {(message.downvotes ?? 0) > 0 ? (() => {
            // Public Chat downvote count: a small thumbs-down before the time,
            // only once someone has downvoted the line. Downvoting itself is in
            // the hold menu, so untouched lines stay clean.
            const active = !!message.downvoted;
            const tint = active ? "#F87171" : "#A1A1AA";
            return (
              <View testID="chat-downvote-count" style={{ flexDirection: "row", alignItems: "center", marginLeft: "auto", marginRight: 6 }}>
                <Icon name="ThumbsDown" size={Math.round(12 * textScale)} color={tint} fill={active ? tint : undefined} />
                <Text style={{ fontSize: 10 * textScale, color: tint, marginLeft: 3, fontVariant: ["tabular-nums"] }}>{formatCount(message.downvotes ?? 0)}</Text>
              </View>
            );
          })() : null}
          <Text className={`${bubble ? "text-white/80" : "text-white/50"} ${(message.downvotes ?? 0) > 0 ? "" : "ml-auto"}`} style={{ fontSize: 11 * textScale }}>
            {formatTime(message.createdAt)}
          </Text>
        </View>

        {(message.replyToContent || message.replyTo) && (
          // The quote hugs its text (a one-word reply no longer gets a
          // full-width box) and wraps to two lines instead of cutting the
          // first one off half way.
          <TouchableOpacity
            activeOpacity={0.6}
            accessibilityRole={replyTargetId && onReplyPress ? "button" : undefined}
            onPress={replyTargetId && onReplyPress ? () => onReplyPress(replyTargetId) : undefined}
            onLongPress={handleLongPress}
            delayLongPress={350}
            style={{
              alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row",
              borderRadius: 12, paddingVertical: 6, paddingLeft: 8, paddingRight: 12,
              marginTop: 2, marginBottom: 6, backgroundColor: "rgba(244,244,245,0.06)",
            }}
          >
            <View style={{ width: 3, borderRadius: 2, backgroundColor: "rgba(244,244,245,0.4)", marginRight: 8 }} />
            <View style={{ flexShrink: 1 }}>
              <Text className="text-white/70 font-semibold" style={{ fontSize: 12 * textScale, lineHeight: Math.round(16 * textScale) }} numberOfLines={1}>
                {message.replyTo?.senderUsername ||
                  message.replyTo?.sender?.displayName ||
                  message.replyTo?.sender?.username ||
                  _copy("copy.04f8996da763", { defaultValue: "user" })}
              </Text>
              <Text className={bubble ? "text-white/80" : "text-white/50"} style={{ fontSize: 12.5 * textScale, lineHeight: Math.round(17 * textScale) }} numberOfLines={2}>
                {stripBold(replyQuoteText(message, t))}
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {message.isDeleted ? (
          <Text className="text-white/30 text-sm">{t("liveChat.messageDeleted")}</Text>
        ) : (
          <>
            {!!giftId && (
              <GroupGiftCard id={giftId} communityId="global" walletAddress={myAddress} canTake={!!myAddress} onLongPress={handleLongPress} />
            )}
            {!!shownBody && (
              // Keyed by what it shows: on iPhone a line swapped to its translation in
              // place kept the old text frame and drew one long line off the screen.
              // A fresh Text lays the new words out (and wraps them) from scratch, and
              // so does one whose words or size changed after it was first drawn.
              <Text
                key={`${isTranslated ? `tr-${(translatedTexts.content || "").length}` : `orig-${shownBody.length}`}-${bodySize}`}
                className={bubble ? "text-white" : "text-white/80"}
                style={{ fontSize: bodySize, lineHeight: Math.round(bodySize * 1.42), flexShrink: 1, alignSelf: "stretch" }}
              >
                {renderLinkedText(
                  isTranslated
                    ? stripDehubLinkMatches(translatedTexts.content || bodyText, dehubLinks).trim()
                    : shownBody,
                  showUserProfile,
                  handleLongPress,
                  bodySize,
                )}
              </Text>
            )}

            {dehubLinks.length > 0 && (
              <View style={{ maxWidth: 320 }}>
                <DehubLinkCards links={dehubLinks} onLongPress={handleLongPress} />
              </View>
            )}

            {/* An outside link gets its share card (image, title, site), as on web. */}
            <View style={{ width: "100%", maxWidth: 320 }}>
              <LinkPreviewCard text={bodyText} />
            </View>

            {gif && (
              <View className="mt-1 rounded-xl overflow-hidden bg-white/5" style={{ maxWidth: 240 }}>
                <SmartImage
                  source={{ uri: gif.url }}
                  recyclingKey={gif.url}
                  style={gifBox(gif)}
                  contentFit="contain"
                />
              </View>
            )}

            {(message.messageType === "audio" || message.messageType === "voice") && (
              <VoiceNotePlayer
                audioUrl={message.audioUrl || message.media?.[0]?.url || ""}
                duration={message.audioDuration}
                compact
              />
            )}

            {attachments.length > 0 && message.messageType !== "audio" && message.messageType !== "voice" && (
              <View className="mt-1 flex-row flex-wrap gap-1">
                {attachments.map((m, i) => {
                  const path = m.url.split(/[?#]/)[0];
                  const file = isAllowedAttachment(path);
                  const ours = path.startsWith(env.SUPABASE_URL + "/storage/v1/object/public/chat-media/");
                  if (ours && /\.(mp4|mov|webm)$/i.test(path)) {
                    return <LiveChatVideo key={m.url} uri={path} mine={isMe} messageId={message._id} onLongPress={handleLongPress} />;
                  }
                  if (ours && (file || /\.(mp3|ogg|m4a|weba)$/i.test(path))) {
                    return (
                      <Pressable key={i} accessibilityRole="link" onLongPress={handleLongPress}
                        onPress={() => {
                          const save = () => { void Linking.openURL(file ? path + "?download" : path).catch(() => undefined); };
                          if (isMe || !file) save();
                          else saveWithCare({ name: attachmentName(path), url: path, reportTarget: path, save });
                        }}
                        className="flex-row items-center rounded-xl bg-white/10 p-3">
                        <Icon name={file ? "FileText" : "Play"} size={18} color="#fff" />
                        <Text className="ml-2 shrink text-white underline" numberOfLines={2}>
                          {file ? attachmentName(path) : t("liveChat.playAttachment", "Play attachment")}
                        </Text>
                      </Pressable>
                    );
                  }
                  return (
                    <Pressable
                      key={i}
                      className="rounded-xl overflow-hidden"
                      onPress={() => setViewing([m.url])}
                      onLongPress={handleLongPress}
                      delayLongPress={350}
                      accessibilityRole="imagebutton"
                    >
                      <SmartImage
                        source={{ uri: m.url }}
                        recyclingKey={m.url}
                        style={{ width: 200, height: 150 }}
                        contentFit="cover"
                      />
                    </Pressable>
                  );
                })}
              </View>
            )}
            <ImageViewerModal images={viewing} onClose={() => setViewing(null)} allowDownload />
          </>
        )}

        {!message.isDeleted ? (
          <LiveChatLineActions
            // Its own per line: a recycled row must not play another line's tip.
            key={message._id}
            messageId={message._id}
            onReply={onReply ? () => onReply(message) : undefined}
            onTip={onTip && !isMe ? () => onTip(message) : undefined}
            tips={message.tips}
            onTranslate={showTranslate && !!bodyText ? (isTranslated ? handleShowOriginal : handleTranslate) : undefined}
            translated={isTranslated}
            onMore={handleLongPress}
            hidden={picking}
            textScale={textScale}
            ink={bubble ? "rgba(255,255,255,0.8)" : undefined}
          />
        ) : null}

        {message.movedToDebate?.id ? <MovedToDebateChip debate={message.movedToDebate} textScale={textScale} /> : null}

        {reactionEntries.length > 0 && (
          <View className="flex-row flex-wrap gap-1 mt-1">
            {reactionEntries.map(([emoji, addrs]) => (
              <TouchableOpacity
                key={emoji}
                onPress={() => (isMe && onShowReactors ? onShowReactors(message._id) : onSelectReaction?.(message._id, emoji))}
                // Holding a reaction under anyone's line opens who left it.
                onLongPress={onShowReactors ? () => onShowReactors(message._id) : undefined}
                delayLongPress={350}
                // A bright ring marks your own reaction; theme passes repaint the fill.
                style={addrs.includes(myAddress) ? { borderWidth: 1.5, borderColor: "#F9FBFF" } : undefined}
                className={`flex-row items-center rounded-full px-2 py-0.5 ${
                  addrs.includes(myAddress) ? "bg-white/20 border border-white/30" : "bg-white/5"
                }`}
              >
                <ReactionGlyph messageId={message._id} emoji={emoji} addresses={addrs} me={myAddress} size={14} still={<InlineEmoji value={emoji} size={14} />} />
                <RollingCount value={addrs.length} className="text-white/50 text-[10px] ml-1" />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    </Pressable>
    </View>
    </GestureDetector>
  );
};

export default memo(LiveChatMessage);
