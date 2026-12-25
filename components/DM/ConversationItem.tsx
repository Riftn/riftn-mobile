import { usePerfProbe } from "../../libs/perfTrace";
import UnreadCountChip from "./UnreadCountChip";
import ReactionAlertBadge, { reactionAlertLine } from "./ReactionAlertBadge";
import type { ChatReactionSummary } from "../../services/dm/dm.api";
import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import { getBadgeHoverOpticalStyle } from "../../libs/misc";
import { measureMessageRow, type MessageLayout } from "../Chat/measureMessageRow";
import React, { memo, useCallback, useMemo, useRef } from "react";
import { Platform, View, Text, TouchableOpacity } from "react-native";
import SmartImage from "../common/SmartImage";
import Animated, { FadeIn } from "react-native-reanimated";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import NewMemberChip from "../common/NewMemberChip";
import OnlineDot from "../common/OnlineDot";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { formatShortAgo } from "../../libs/date.util";
import { CHAT_ROW_MIN_HEIGHT, CHAT_ROW_PHOTO, CHAT_ROW_RADIUS, ChatCard, useChatCardAccent } from "./ChatCard";
import type { DmConversation, DmMessage, DmUser } from "../../services/dm/dm.types";
import { getOtherParticipant } from "../../services/dm/dm.types";
import { useUnreadCount } from "../../store/dm.store";
import { dmDraftKey } from "../../libs/draft-cache";
import { useTranslation } from "react-i18next";
import { isEncryptedContent } from "../../libs/dm-e2ee/crypto";
import { encryptedMediaLabel } from "../../libs/dm-e2ee/media-label";
import { useDraftText } from "../../hooks/useDraft";
import { useLiveTarget } from "../../hooks/useIsUserLive";
import { openLiveTarget } from "../../libs/openLiveTarget";
import { previewLinks } from "../../libs/dehub-links";
import SwipeableRow, { type SwipeAction } from "../common/SwipeableRow";
import { useAppTheme } from "../../context/ThemeContext";
import { BulkTick, MarkedUnreadDot } from "./BulkChatBar";
import { NoteFaceRing, NoteTag } from "./NotesSheet";
import { MomentAvatarOutline, useFaceMoment, useOpenMoments } from "../Stories/MomentPeek";
import type { NoteEntry } from "../../services/notes.service";
import { stripBold } from "../../libs/bold-markup";
import { localizeDmCallPreview } from "../../libs/callNote";

interface ConversationItemProps {
  conversation: DmConversation;
  myUserId?: string;
  myAddress?: string;
  onPress: (conversation: DmConversation, otherUser: DmUser | undefined) => void;
  onLongPress?: (conversation: DmConversation, otherUser: DmUser | undefined, layout?: MessageLayout) => void;
  onAvatarPress?: (otherUser: DmUser | undefined) => void;
  /** Revealed by swiping the row left. Omit either one to hide that action. */
  onDelete?: (conversation: DmConversation, otherUser: DmUser | undefined) => void;
  onBlock?: (conversation: DmConversation, otherUser: DmUser | undefined) => void;
  /** Fade in on mount: for a conversation that arrives while the list is up. */
  animateIn?: boolean;
  /** Picking several chats: the row shows a tick, a tap toggles it, swipes are off. */
  selecting?: boolean;
  checked?: boolean;
  /** You marked this chat unread yourself. */
  markedUnread?: boolean;
  /** "Mark unread from here": the count from that message (0 = a plain dot). */
  markedUnreadCount?: number;
  /** Pinned to the top of the Messages list. */
  pinned?: boolean;
  /** Reactions to your messages here that you haven't seen yet. */
  reactions?: ChatReactionSummary | null;
  /** Notes up now, by author wallet: theirs shows on the preview line with a ring on the face. */
  notesByAuthor?: Map<string, NoteEntry>;
  onNotePress?: (entry: NoteEntry) => void;
}

const ConversationItemComponent: React.FC<ConversationItemProps> = ({
  conversation,
  myUserId,
  myAddress,
  onPress,
  onLongPress,
  onAvatarPress,
  onDelete,
  onBlock,
  animateIn = false,
  selecting = false,
  checked = false,
  markedUnread = false,
  markedUnreadCount = 0,
  pinned = false,
  reactions = null,
  notesByAuthor,
  onNotePress,
}) => {
  usePerfProbe("ConversationRow");
  const { t } = useTranslation();
  const { colors, isLight, isMinimal } = useAppTheme();
  const accent = useChatCardAccent();
  const other = useMemo(
    () => getOtherParticipant(conversation, myUserId, myAddress),
    [conversation, myUserId, myAddress],
  );

  const unreadCount = useUnreadCount(conversation._id, myUserId);
  const note = other?.address ? notesByAuthor?.get(other.address.toLowerCase()) ?? null : null;

  /*
   * An unsent message left in this thread's composer, shown in place of the
   * last message the way every mail and chat client does it. Without it a saved
   * draft is invisible from the list and so indistinguishable from a lost one.
   */
  const draft = useDraftText(dmDraftKey(myAddress, other?.address));

  const displayName = other?.displayName || other?.username || t("settings.unknown");
  const username = other?.username;
  const avatarUrl = getAvatarUrl(other?.avatarImageUrl);
  const badgeImg = getBadgeUrlFor(other as any);
  const liveTarget = useLiveTarget(other?.address, username);
  const live = !!liveTarget;
  const moment = useFaceMoment(selecting ? null : other?.address);
  const openMoments = useOpenMoments(other?.address);

  // Last message preview
  const { previewText, previewIcon } = useMemo(() => {
    const msgs = conversation.messages;
    if (!msgs?.length) return { previewText: t("dm.startConversation"), previewIcon: null };
    // messages come newest-first from the store
    const last = msgs[0] as DmMessage;
    const isMine = last.author === "me";
    const withPrefix = (s: string) => (isMine ? t("dm.youSaid", { text: s }) : s);
    const mediaLabel = last.encMedia ? encryptedMediaLabel(last.encMedia, t) : t("dm.photo");

    if (last.msgType === "voice") {
      return {
        previewText: withPrefix(t("dm.voiceNote")),
        previewIcon: "mic" as const,
      };
    }
    // Standalone tip message (msgType === 'tip') — centred system pill
    if (last.msgType === "tip") {
      const sym = last.tipSymbol && last.tipSymbol !== "DHB" ? last.tipSymbol : null;
      const amt = last.tipAmount
        ? sym
          ? `${Number(last.tipAmount).toLocaleString()} ${sym}`
          : t("dm.tokenAmount", { amount: Number(last.tipAmount).toLocaleString() })
        : sym || t("dm.tokensUnit");
      return {
        previewText: isMine ? t("dm.youTipped", { amount: amt }) : t("dm.tipped", { amount: amt }),
        previewIcon: "diamond" as const,
      };
    }
    // Tipped message (regular content with voluntary tip attached)
    if (last.tipAmount && last.tipAmount > 0) {
      const amt = last.tipSymbol && last.tipSymbol !== "DHB"
        ? `${Number(last.tipAmount).toLocaleString()} ${last.tipSymbol}`
        : t("dm.tokenAmount", { amount: Number(last.tipAmount).toLocaleString() });
      const contentPreview = stripBold(previewLinks(last.content ?? "")).replace(/\n/g, " ")?.trim();
      const msgLabel = last.msgType === "gif" ? "GIF" : last.msgType === "media" ? mediaLabel : contentPreview || t("dm.message");
      return {
        previewText: withPrefix(`${msgLabel} · ${amt}`),
        previewIcon: "diamond" as const,
      };
    }
    // Per-message fee message (paymentStatus set but no tipAmount — fee-based)
    if (last.paymentStatus || last.paymentTxHash) {
      const contentPreview = stripBold(previewLinks(last.content ?? "")).replace(/\n/g, " ")?.trim();
      const msgLabel = last.msgType === "gif" ? "GIF" : last.msgType === "media" ? mediaLabel : contentPreview || t("dm.message");
      return {
        previewText: withPrefix(t("dm.paidPreview", { label: msgLabel })),
        previewIcon: "diamond" as const,
      };
    }
    if (last.msgType === "gif") {
      return { previewText: withPrefix("GIF"), previewIcon: "gif" as const };
    }
    if (last.msgType === "media" && last.encMedia) {
      const kind = last.encMedia.kind;
      return {
        previewText: withPrefix(mediaLabel),
        previewIcon: kind === "video" ? ("videocam" as const) : kind === "image" ? ("image" as const) : null,
      };
    }
    if (last.msgType === "media") {
      const hasVideo = last.mediaUrls?.some(
        (m) => typeof m === "object" && (m.type?.includes("video") || m.mimeType?.includes("video")),
      );
      return {
        previewText: withPrefix(hasVideo ? t("dm.video") : t("dm.photo")),
        previewIcon: hasVideo ? ("videocam" as const) : ("image" as const),
      };
    }
    if (last.isForwarded) {
      return {
        previewText: withPrefix(t("dm.forwardedMessage")),
        previewIcon: "arrow-redo" as const,
      };
    }
    // A line the store has not opened yet (or cannot open on this device)
    // must never show its envelope.
    if (last.undecryptable || isEncryptedContent(last.content)) {
      return {
        previewText: withPrefix(`🔒 ${t("messages.encryptedPreview")}`),
        previewIcon: null,
      };
    }
    const text = localizeDmCallPreview(last, t) ?? stripBold(previewLinks(last.content ?? "")).replace(/\n/g, " ");
    return {
      previewText: withPrefix(text),
      previewIcon: null,
    };
  }, [conversation.messages, t]);

  // A reaction newer than the last message takes the preview line, so
  // "Reacted ❤️ to your message" reads at a glance instead of a bare dot.
  const reactionLine = useMemo(() => {
    if (!reactions) return null;
    const lastAt = conversation.messages?.[0]?.createdAt;
    if (lastAt && new Date(reactions.last.at).getTime() < new Date(lastAt).getTime()) return null;
    return reactionAlertLine(t as any, reactions, { named: false });
  }, [reactions, conversation.messages, t]);

  const timeStr = useMemo(() => {
    const last = conversation.messages?.[0];
    return formatShortAgo(
      last?.createdAt || conversation.lastMessageAt || conversation.updatedAt,
    );
  }, [conversation]);

  const handlePress = useCallback(
    () => onPress(conversation, other),
    [conversation, other, onPress],
  );

  const row = useRef<View>(null);
  const handleLongPress = useCallback(() => {
    if (!onLongPress) return;
    if (Platform.OS !== "android" || selecting) return onLongPress(conversation, other);
    measureMessageRow(row, layout => onLongPress(conversation, other, layout));
  }, [conversation, other, onLongPress, selecting]);

  const handleAvatarPress = useCallback(
    () => onAvatarPress?.(other),
    [other, onAvatarPress],
  );

  const swipeActions = useMemo<SwipeAction[]>(() => {
    const list: SwipeAction[] = [];
    if (selecting) return list;
    if (onBlock) {
      list.push({
        key: "block",
        label: t("common.block"),
        icon: "ban-outline",
        color: "#3F3F46",
        onPress: () => onBlock(conversation, other),
      });
    }
    if (onDelete) {
      list.push({
        key: "delete",
        label: t("common.delete"),
        icon: "trash-outline",
        color: "#DC2626",
        onPress: () => onDelete(conversation, other),
        destructive: true,
      });
    }
    return list;
  }, [onBlock, onDelete, conversation, other, t, selecting]);

  return (
    <Animated.View ref={row} collapsable={false} entering={animateIn ? FadeIn.duration(250) : undefined}>
      <ChatCard unread={unreadCount > 0 || markedUnread || !!reactions} checked={selecting && checked}>
      <SwipeableRow actions={swipeActions} backgroundClassName="">
      <TouchableOpacity
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={400}
        activeOpacity={0.7}
        accessibilityState={selecting ? { selected: checked } : undefined}
        testID={selecting ? (checked ? "chat-row-checked" : "chat-row-unchecked") : undefined}
        className="flex-row items-center px-4 py-2.5 gap-3"
        style={{ minHeight: CHAT_ROW_MIN_HEIGHT }}
      >
        {selecting && <BulkTick checked={checked} />}
        <TouchableOpacity
          disabled={selecting}
          onPress={moment ? () => void openMoments() : liveTarget ? () => openLiveTarget(liveTarget) : handleAvatarPress}
          activeOpacity={0.8}
          className="relative"
        >
          <Avatar
            uri={
              avatarUrl && avatarUrl !== "default-avatar"
                ? avatarUrl
                : undefined
            }
            size={CHAT_ROW_PHOTO}
            radius={CHAT_ROW_RADIUS}
            name={displayName}
            live={live}
          />
          {note && !live && <NoteFaceRing note={note.note} size={CHAT_ROW_PHOTO} />}
          <MomentAvatarOutline peek={moment} radius={CHAT_ROW_RADIUS} />
        </TouchableOpacity>

        <View className="flex-1 min-w-0 justify-center">
          <View className="flex-row items-center gap-1.5">
            <View className="flex-1 min-w-0 flex-row items-center gap-1.5">
              {/* Name and badge share one gap-free row so the badge sits on the
                  name's baseline at the feed's spacing; the online dot follows. */}
              <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 }}>
                <Text
                  className="text-[16px] font-bold text-white"
                  style={{ flexShrink: 1, lineHeight: 21 }}
                  numberOfLines={1}
                >
                  {displayName}
                </Text>
                <PremiumMark address={other?.address} size={15} style={{ height: 20, marginLeft: 3 }}>
                  {badgeImg && (
                    <BadgeArtwork source={badgeImg} style={getBadgeHoverOpticalStyle(badgeImg, 14, 0, 20)} contentFit="contain" />
                  )}
                </PremiumMark>
              </View>
              <OnlineDot address={other?.address} />
              <NewMemberChip address={other?.address} />
              {username && (
                <Text
                  className="text-theme-neutrals-500 text-[14px]"
                  style={{ flexShrink: 1, maxWidth: "45%" }}
                  numberOfLines={1}
                >
                  @{username}
                </Text>
              )}
            </View>
            {/* Something new: the time takes the theme colour. */}
            <Text
              className="text-[13px] text-theme-neutrals-500"
              style={[{ fontVariant: ["tabular-nums"] }, unreadCount > 0 && { color: isLight || isMinimal ? colors.foreground : accent, fontWeight: "600" }]}
            >
              {timeStr}
            </Text>
            {pinned && <View testID="chat-pinned" style={{ transform: [{ rotate: "45deg" }] }}><Icon name="Pin" size={13} color="#808089" /></View>}
            {markedUnread && !(unreadCount > 0) && !reactions && (markedUnreadCount > 0 ? <UnreadCountChip count={markedUnreadCount} /> : <MarkedUnreadDot />)}
            <ReactionAlertBadge reactions={reactions} rowKey={`dm:${conversation._id}`} />
            <UnreadCountChip count={unreadCount} />
          </View>
          <View className="flex-row items-center gap-1 mt-0.5">
            {!draft && !reactionLine && (previewIcon === "gif" ? (
              <Text style={{ fontSize: 10, fontWeight: '800', color: colors.foreground }}>GIF</Text>
            ) : previewIcon && (
              <Icon name={previewIcon === "mic" ? "Mic" : previewIcon === "diamond" ? "Gem" : previewIcon === "videocam" ? "Video" : previewIcon === "image" ? "Image" : previewIcon === "arrow-redo" ? "Forward" : "MessageSquare"} size={13} color={colors.foreground} />
            ))}
            {!draft && !reactionLine && note && onNotePress && <NoteTag entry={note} onPress={() => onNotePress(note)} />}
            {draft ? (
              <Text className="text-[14px] flex-1 text-white" numberOfLines={1}>
                <Text className="text-white font-medium">{t("dm.draftLabel")} </Text>
                {draft}
              </Text>
            ) : reactionLine ? (
              <Text testID="reaction-alert-line" className="text-[14px] flex-1 text-white font-bold" numberOfLines={1}>
                {reactionLine}
              </Text>
            ) : (
              <Text
                className={`text-[14px] flex-1 ${
                  unreadCount > 0
                    ? "text-white font-bold"
                    : "text-theme-neutrals-400 font-normal"
                }`}
                style={{ lineHeight: 19 }}
                numberOfLines={2}
              >
                {previewText}
              </Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
      </SwipeableRow>
      </ChatCard>
    </Animated.View>
  );
};

export default memo(ConversationItemComponent);
