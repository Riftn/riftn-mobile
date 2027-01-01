import ReplyTarget, { MoreActions } from "../Chat/ReplyTarget";
import { GestureDetector } from "react-native-gesture-handler";
import { chatDoubleTap, chatDoubleTapHaptic } from "../../libs/chat-double-tap";
import { chatDoubleTapEmoji } from "../../libs/tap-reaction-layer";
import { usePanelScrollEvents } from "../../hooks/useFeedScrollLifecycle";
import { createUnreadJumpCount } from "../../libs/unreadJumpCount";
import { communityListWindow } from "../../libs/chatListWindow";
import { FEED_PAGE_LEAD } from "../../libs/pageLead";
import { useAppPrefs, useChatTextScale } from "../../hooks/useAppPrefs";
import { formatClockTime } from "../../libs/date.util";
import { openMessageReport } from "../common/MessageReportHost";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { useKeyboardSwap } from "../../hooks/useKeyboardSwap";
import { useListLanding } from "../../hooks/useListLanding";
import { useSurfaceDraft, draftIdentity } from '../../hooks/useSurfaceDraft';
import { useDraftState } from '../../hooks/useDraftState';
import ChatPetBadge from "../Pet/ChatPetBadge";
import SwipeToReply from "../Chat/SwipeToReply";
import { MessageMenuHost, useMenuAutoFollow, useMessageMenu } from "../Chat/MessageMenuHost";
import { measureMessageRow, type MessageLayout } from "../Chat/measureMessageRow";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MessageActionLayer from "../Chat/MessageActionLayer";
import { spanText } from "../../libs/short-span";
/**
 * CommunityChatPanel
 * =========== * Mobile counterpart to web's CommunityChat, and the community sibling of
 * TVChatPanel: the message row is the same row — same display-name fallback
 * chain, same staking badge, same `h:mm AM/PM` stamp, same quoted-reply block
 * and reaction pills — so a message reads identically in either place.
 *
 * On top of that row sits the community layer:
 *   - a pinned banner that jumps to and flashes the pinned message
 *   - a long-press action sheet (reply / copy / edit / pin / delete), each
 *     entry gated on the right the server would check
 *   - the restriction states (not a member, muted, posting revoked) rendered
 *     in place of the composer
 *   - the slow-mode hint and post-send countdown
 *
 * The database is the authority on every one of these — the gating here only
 * avoids offering a control that would be refused.
 *
 * GIFs and voice notes, as on web, sit behind abilities.can("send_media"):
 * a GIF posts its GIPHY URL, a voice note is uploaded through the same
 * dm-upload-media function web uses and posts the stored URL. Photos follow
 * Public Chat's rules (JPG, PNG, GIF, WebP up to 10MB), with the typed line
 * as the caption.
 *
 * Sizing is the caller's job: this fills whatever box it is given (flex: 1).
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { runWithPermissions } from "../../libs/permissions.util";
import { holderGateOf, runHolderCheck } from "../../libs/holder-gate";
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ActivityIndicator,
  Platform,
  StyleSheet,
  type LayoutChangeEvent,
} from "react-native";
import Animated from "react-native-reanimated";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import SmartImage from "../common/SmartImage";
import { ChatLinesSkeleton } from "../LiveChat/ChatLinesSkeleton";
import { Image } from "expo-image";
import { storageImageSource } from "../../libs/cdnImage";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { runCatchUp } from "./CatchUpSheet";
import { isCatchUpCommand } from "../../libs/community-recap";
import { CHAT_LIMIT as MAX_LEN, PREVIEW_LIMIT, messagePreview, toolCopy } from "../../libs/community-tools";
import CommunityChatTools from "./CommunityChatTools";
import { outgoing, quoteDraft, roomLabels } from "../../libs/community-extras";
import { BuyAlertCard, parseBuyAlert } from "./BuyAlertCard";
import { chatBlock } from "../../libs/community-blocks";
import CommunityBlock from "./CommunityBlock";
import Icon from "../ui/Icon";
import type { IconName } from "../ui/Icon";
import Avatar from "../common/Avatar";
import { getAvatarUrl, getBadgeUrl, resolveBadgeBalance } from "../../libs/misc";
import { copyToClipboard } from "../../libs/clipboard.utils";
import { canLinkMessage, chatMessageLink, copyChatMessageLink, copyLinkLabel, useLinkedMessage } from "../../libs/chatMessageLink";
import { publicRoom } from '../../libs/community-sessions';
import { canRespondToChoices, parseChoices } from "../../libs/community-choices";
import { CommunityChoices } from "./CommunityChoices";
import { toastSuccess } from "../../libs/toast";
import { useUser } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useCommunityChat } from "../../hooks/useCommunityChat";
import { useAnnounceTyping } from "../../libs/community-typing";
import { useChatRide } from "../../hooks/useKeyboardRide";
import { getCommunityAbilities, isForever } from "../../libs/community-permissions";
import { communityKindOf } from "../../libs/community-kinds";
import type { Community, CommunityChatMessage, CommunityMember } from "../../types/community";
import { DehubLinkCards, MAX_CARDS_PER_MESSAGE } from "../common/DehubLinkCard";
import LinkPreviewCard from "../common/LinkPreviewCard";
import { renderLinkEmojis } from "../common/LinkEmoji";
import { findDehubLinks, stripDehubLinkMatches } from "../../libs/dehub-links";
import { chatBodyText } from "../../libs/chat-gif";
import { GROUP_GIFT_MESSAGE_TYPE, groupGiftId } from "../../libs/group-gift";
import { useAppTokensEnabled } from "../../hooks/useAppTokens";
import GroupGiftCard from "./GroupGiftCard";
import GroupGiftSheet from "./GroupGiftSheet";
import { AssetRefCards, MAX_ASSET_CARDS_PER_MESSAGE } from "../common/AssetRefCard";
import { findAssetRefs, stripAssetRefs } from "../../libs/asset-refs";
import MentionSuggestions from "../common/MentionSuggestions";
import EmojiSheet from "../Upload/EmojiSheet";
import { pushRecent, recentFirst } from "../../libs/emoji";
import WhenOpened from "../ui/WhenOpened";
import LanguageSelectModal from "../Settings/LanguageSelectModal";
import { useComposeTranslate } from "../../hooks/useComposeTranslate";
import { sendAIChat } from "../../services/ai.service";
import { InlineEmoji, expandEmojiTokens } from "../common/EmojiText";
import { ReactionArrivalScope, ReactionGlyph, RollingCount, useReactionHost } from "../ChatReactions/ReactionArrival";
import { useMentions } from "../../hooks/useMentions";
import { useCommunityJoinLines } from "../../hooks/useCommunityJoinLines";
import type { MentionUser } from "../../services/mention.service";
import { ChatReactorsSheet } from "./ChatReactorsSheet";
import TranslateButton from "../ui/TranslateButton";
import { canTranslateDm, getDmTranslation, shouldAutoTranslateDm, toggleDmTranslation, translateDmAndAbove, useDmTranslation } from "../../libs/dm-translation-store";
import { getUserLanguage } from "../../services/translation.service";
import { useSaveGifAction } from "../../hooks/useSaveGifAction";
import { pastedGif } from "../../libs/pasted-gif";
import GifPicker from "../DM/GifPicker";
import VoiceNotePlayer from "../Comments/VoiceNotePlayer";
import ImageViewerModal from "../common/ImageViewerModal";
import { useVoiceRecorder, VoiceNoteRecordingOverlay } from "../Comments/VoiceNoteRecorder";
import type { VoiceNoteResult } from "../Comments/VoiceNoteRecorder";
import { uploadLiveChatImage } from "../../services/livechat.service";
import { toastError, toastInfo } from "../../libs/toast";
import { readTerm } from "./useGroupBoost";
import { takeShare } from "../../libs/shared-in";
import { groupShareTarget } from "../../libs/share-targets";
import { shareTargetUsed } from "../../modules/media-bridge";
import { shrinkPickedPhoto, type PickedPhoto } from "../../libs/photo-upload-prep";
import { useNoteHold, useNoteMode, useVideoNoteRecorder, VideoNoteOverlay, NoteHoldHint, type NoteGesture } from "../DM/VideoNote";
import RoundVideoNote from "../DM/RoundVideoNote";
import { askAiAdmin, getCommunityMemberRow } from "../../services/communities.service";
import { MemberActionsSheet, canTargetMember } from "./manage/MemberActionsSheet";
import { translateCopy as _translateCopy } from "../../i18n/copy";
import ChatDayPill, { chatDayKey } from "../DM/ChatDayPill";
import { UnreadMarker, ThreadJumpButton } from "../DM/UnreadJump";
import { CHAT_BUBBLE_HEX, useChatBubbleColor } from "../../libs/chat-bubble-color";
import { useAppTheme } from "../../context/ThemeContext";
import { CommunityPinBar } from "./CommunityPinBar";
import { CommunityPinsSheet } from "./CommunityPinsSheet";
import type { UnreadAnchor } from "../../libs/chatUnreadAnchor";
import { anchorFromReadSpot, countFromLine, spotBefore } from "../../libs/chatReadPosition";
import { useChatPrefs } from "../../hooks/useChatPrefs";
import { useChatReadPosition } from "../../hooks/useChatReadPosition";
import { roomChatId } from "../../services/dm/dm.api";
import DeleteMessageSheet, { resolveDelete, type DeleteRequest } from "../DM/DeleteMessageSheet";
import { stripBold } from "../../libs/bold-markup";
import { personName, shortWallet } from "../../libs/person-name";
import NameBadge from "../common/NameBadge";
import { wallRows } from "../common/RowWall";
import EmptyArt from "../ui/EmptyArt";

const REACTION_EMOJIS = ["🔥", "❤️", "😂", "👀", "💯", "🙌"];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
const COMPOSER_ICON = "#A1A1AA";
const COMPOSER_ACTIVE = "#F4F4F5";
const COMPOSER_ICON_OFF = "#52525B";
/** Rendered window, oldest end trimmed. Grown by the "show earlier" header. */
const PAGE = 30;
/** History pages a chat may pull in at open to reach where you left off. */
const MAX_READ_SPOT_PAGES = 10;
const FLASH_MS = 1500;
/** Long enough for the action sheet to finish dismissing before the delete sheet. */
const ALERT_DELAY_MS = 250;

const MONTHS = [
  () => _translateCopy("copy.5c5db120cb11", { defaultValue: "Jan" }),
  () => _translateCopy("copy.caf71b3f582d", { defaultValue: "Feb" }),
  () => _translateCopy("copy.b4b7d3818dbf", { defaultValue: "Mar" }),
  () => _translateCopy("copy.617531b4fec3", { defaultValue: "Apr" }),
  () => _translateCopy("copy.8c78fe5b9936", { defaultValue: "May" }),
  () => _translateCopy("copy.b27fd46ed1b6", { defaultValue: "Jun" }),
  () => _translateCopy("copy.c43f56b9807e", { defaultValue: "Jul" }),
  () => _translateCopy("copy.41e1d82aa990", { defaultValue: "Aug" }),
  () => _translateCopy("copy.451e2b719061", { defaultValue: "Sep" }),
  () => _translateCopy("copy.6877e8494c3a", { defaultValue: "Oct" }),
  () => _translateCopy("copy.3e630d2964a0", { defaultValue: "Nov" }),
  () => _translateCopy("copy.f2a0cfbcf191", { defaultValue: "Dec" }),
];

const formatClock = (date: Date): string => formatClockTime(date);

/** `4 Aug, 9:05 PM` — built by hand so it does not depend on Intl being present. */
const formatWhen = (date: Date): string =>
  `${date.getDate()} ${MONTHS[date.getMonth()]()}, ${formatClock(date)}`;

const humaniseInterval = (seconds: number): string => {
  if (seconds < 60) return spanText({ second: seconds });
  if (seconds < 3600) return spanText({ minute: Math.round(seconds / 60) }, { roomy: true });
  return spanText({ hour: Math.round(seconds / 3600) });
};

/** Client-only list rows for "Name joined"; never sent or stored. */
const JOIN_LINE_TYPE = "member_join";

const mmss = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}`;

// List props that never change live out here: FlatList is a PureComponent, and
// one fresh prop per render re-renders every row on screen.
const KEEP_POSITION = { minIndexForVisible: 0 };
const messageKey = (m: CommunityChatMessage) => m.id;

// ─── Message row ─────────────────────────────────────────────────────────────

type HeldLine = { message: CommunityChatMessage; layout?: MessageLayout; /** How far the reply box is up when the line is held. */ inset?: number };

interface ChatRowProps {
  message: CommunityChatMessage;
  myAddress: string;
  flashing: boolean;
  canReact: boolean;
  canChoose: boolean;
  /** A member can take a share of a gift. */
  isMember: boolean;
  onLongPress: (held: HeldLine) => void;
  onToggleReaction: (id: string, emoji: string) => void;
  onShowReactors: (message: CommunityChatMessage, emoji: string) => void;
  onOpenProfile: (identifier: string, wallet?: string) => void;
  onJumpToMessage: (id: string) => Promise<void>;
  /** This chat's Bubble colour for your own lines; unset keeps the theme look. */
  mineColor?: string | null;
}

const ChatRow: React.FC<ChatRowProps> = ({ message, myAddress, flashing, canReact, canChoose, isMember, onLongPress, onToggleReaction, onShowReactors, onOpenProfile, onJumpToMessage, mineColor }) => {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const rowRef = useRef<View>(null);
  const holdMessage = useCallback(() => {
    if (Platform.OS !== "android") return onLongPress({ message });
    measureMessageRow(rowRef, layout => onLongPress({ message, layout }));
  }, [message, onLongPress]);
  const isMe = !!myAddress && message.wallet_address?.toLowerCase() === myAddress;
  const bubbleTheme = useAppTheme();
  const displayName =
    message.display_name ||
    message.username ||
    shortWallet(message.wallet_address) ||
    t("communities.chatPanel.anon", { defaultValue: "Anon" });
  const avatarUrl = getAvatarUrl(message.avatar_url || "");
  const badgeImg = getBadgeUrl(resolveBadgeBalance({ badgeBalance: message.badge_balance }), { username: message.username });

  const reactionEntries = useMemo(
    () => Object.entries(message.reactions || {}).filter(([, addrs]) => addrs.length > 0),
    [message.reactions],
  );
  useReactionHost(message.id);
  // Double tap someone else's message: the reaction picked in Settings >
  // Appearance (the heart by default). Hold still opens the full picker.
  const reactions = message.reactions;
  const doubleTap = useMemo(() => chatDoubleTap(canReact && !isMe && !!myAddress, () => {
      const emoji = chatDoubleTapEmoji(REACTION_EMOJIS);
      // Only adds: a second double tap never takes the reaction back.
      if (reactions?.[emoji]?.some((a) => a?.toLowerCase() === myAddress)) return;
      chatDoubleTapHaptic();
      onToggleReaction(message.id, emoji);
    }), [canReact, isMe, myAddress, reactions, onToggleReaction, message.id]);

  const profileId = message.username || message.wallet_address;
  // A tapped picture opens full screen, with Download.
  const [viewing, setViewing] = useState<string[] | null>(null);

  // Web sends a GIF with its URL as the message body and the same URL in
  // image_url. The picture is already on screen, so printing the body as well
  // just puts a stray link under it — drop it, and the link card with it.
  const textScale = useChatTextScale();
  const bodyText = useMemo(() => chatBodyText(message), [message]);
  const giftId = groupGiftId(message);
  const block = useMemo(() => chatBlock(bodyText), [bodyText]);

  // A shop item, an event or another community dropped into a channel arrived
  // as a bare URL; card it the same way the feed and DMs now do.
  const dehubLinks = useMemo(
    () => block ? [] : findDehubLinks(bodyText).slice(0, MAX_CARDS_PER_MESSAGE),
    [bodyText, block],
  );
  const linkFreeContent = useMemo(
    () => (dehubLinks.length ? stripDehubLinkMatches(bodyText, dehubLinks) : bodyText),
    [bodyText, dehubLinks],
  );
  // Same for a contract address or a ticker dropped into a channel.
  const assetRefs = useMemo(
    () => block ? [] : findAssetRefs(linkFreeContent).slice(0, MAX_ASSET_CARDS_PER_MESSAGE),
    [linkFreeContent, block],
  );
  const displayContent = useMemo(
    () => stripAssetRefs(linkFreeContent, assetRefs),
    [linkFreeContent, assetRefs],
  );
  // Translate from the hold menu swaps the words for the translation, with
  // "Show original" under them, the same as DMs.
  const translation = useDmTranslation(message.id);
  const translatedText = translation?.status === "shown" ? translation.text : null;
  const visibleText = translatedText ?? displayContent;
  const canExpand = (!block || translatedText !== null) && visibleText.length > PREVIEW_LIMIT;
  // A small Translate under lines in another language, as on web: holding
  // the message to find it was a step too many.
  const offerTranslate = useMemo(
    () => !isMe && !giftId && !!bodyText && shouldAutoTranslateDm(bodyText, getUserLanguage()),
    [isMe, giftId, bodyText],
  );

  const choices = useMemo(() => message.message_type === "text" && !message.edited_at && canLinkMessage(message.id)
    ? parseChoices(message.content || "", i18n.language) : null,
  [message.message_type, message.edited_at, message.id, message.content, i18n.language]);
  const bubble = (
    <GestureDetector gesture={doubleTap}>
    <View collapsable={false}>
    <Pressable
      ref={rowRef}
      collapsable={false}
      onLongPress={holdMessage}
      delayLongPress={300}
      className="flex-row gap-3 px-4 py-1.5 justify-start items-start"
      style={flashing ? styles.flash : undefined}
    >
      {/* Club layout: picture on the left, name and time on one line, the
          words straight on the page with no bubble. A Bubble colour picked
          for this chat still fills your own lines. */}
      <Pressable accessibilityRole="button" accessibilityLabel={displayName} onPress={() => profileId && onOpenProfile(profileId, message.wallet_address)}>
        <Avatar uri={avatarUrl} size={36} name={displayName} />
      </Pressable>

      <View
        className={`flex-1 min-w-0${isMe && mineColor ? ` rounded-[12px] px-3 py-2${bubbleTheme.isLight ? " dark-surface" : ""}` : ""}`}
        style={isMe && mineColor ? { backgroundColor: mineColor } : undefined}
      >
        <View className="flex-row items-baseline gap-1.5 mb-0.5 flex-wrap">
          <Text
            className="font-bold text-white shrink"
            style={{ fontSize: 14 * textScale }}
            numberOfLines={1}
            onPress={() => profileId && onOpenProfile(profileId, message.wallet_address)}
          >
            {displayName}
          </Text>
          <NameBadge address={message.wallet_address} badge={badgeImg} size={14 * textScale} lineHeight={20 * textScale} rowGap={6} />
          <ChatPetBadge address={message.wallet_address} fontSize={14 * textScale} marginLeft={0} />
          {!!message.pinned_at && <Icon name="Pin" size={10} color="#A1A1AA" />}
          <Text className="text-white/60 text-xs">
            {formatClock(new Date(message.created_at))}
          </Text>
        </View>

        {!!message.reply_to && (
          <Pressable
            className="bg-white/5 rounded-lg px-2.5 py-1.5 mb-1"
            onPress={() => void onJumpToMessage(message.reply_to!.id)}
            onLongPress={holdMessage}
            delayLongPress={300}
            accessibilityRole="button"
            accessibilityLabel={t("communities.jumpToReply", { defaultValue: "Jump to replied message" })}
          >
            <Text className="text-zinc-300 text-[11px] font-medium" numberOfLines={1}>
              {message.reply_to.sender_name}
            </Text>
            <Text className="text-white/50 text-xs" numberOfLines={1}>
              {stripBold(message.reply_to.content)}
            </Text>
          </Pressable>
        )}

        {message.message_type === "video_note" && !!message.image_url ? (
          <View style={{ marginTop: 2, marginBottom: 4 }}>
            <RoundVideoNote uri={message.image_url} onLongPress={holdMessage} />
          </View>
        ) : giftId ? (
          <GroupGiftCard id={giftId} communityId={message.community_id} walletAddress={myAddress} canTake={!!myAddress && isMember} onLongPress={holdMessage} />
        ) : message.message_type === "voice" && !!message.image_url ? (
          <View style={{ marginBottom: 4, maxWidth: 260 }}>
            <VoiceNotePlayer audioUrl={message.image_url} compact />
          </View>
        ) : !!message.image_url && (
          <Pressable
            onPress={() => setViewing([message.image_url!])}
            onLongPress={holdMessage}
            delayLongPress={300}
            accessibilityRole="imagebutton"
          >
            <Image
              source={storageImageSource(message.image_url, 180)}
              style={styles.messageImage}
              contentFit="cover"
            />
          </Pressable>
        )}
        <ImageViewerModal images={viewing} onClose={() => setViewing(null)} allowDownload />

        {/* A shared community or invite leads the message and its words follow,
            matching the DM bubble. The long press reaches through the card so
            reacting to a shared invite works like any other message. */}
        {dehubLinks.length > 0 && (
          <View style={displayContent ? { marginBottom: 6 } : undefined}>
            <DehubLinkCards links={dehubLinks} onLongPress={holdMessage} />
          </View>
        )}

        {giftId ? null : block && translatedText === null ? (
          <CommunityBlock block={block} scale={textScale} hold={holdMessage} />
        ) : !!displayContent && (
          <Text className="text-white/80" style={{ fontSize: 15 * textScale, lineHeight: Math.round(21 * textScale) }}>{expandEmojiTokens(renderLinkEmojis(expanded ? visibleText : messagePreview(visibleText), { onLongPress: holdMessage }), { fontSize: 15 * textScale })}</Text>
        )}
        {canExpand && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}>
            <Text className="text-white/80 underline py-1">{expanded ? toolCopy(i18n.language).less : toolCopy(i18n.language).more}</Text>
          </Pressable>
        )}
        {!translation && offerTranslate && (
          <View className="pt-1 self-start">
            <TranslateButton
              inline
              isTranslated={false}
              isLoading={false}
              onTranslate={() => void toggleDmTranslation(message.id, bodyText)}
              onShowOriginal={() => void toggleDmTranslation(message.id, bodyText)}
            />
          </View>
        )}
        {!!translation && (
          <View className="pt-1">
            <TranslateButton
              inline
              showTranslateLabel
              isTranslated={translation.status === "shown"}
              isLoading={translation.status === "loading"}
              onTranslate={() => void toggleDmTranslation(message.id, bodyText)}
              onShowOriginal={() => void toggleDmTranslation(message.id, bodyText)}
              textLang={translation.status === "loading" ? null : translation.lang}
            />
          </View>
        )}

        <LinkPreviewCard text={bodyText} />
        <AssetRefCards refs={assetRefs} />

        {!!message.edited_at && (
          <Text className="text-zinc-400 text-xs mt-0.5">
            {t("communities.chatPanel.edited", { defaultValue: "edited" })}
          </Text>
        )}

        {reactionEntries.length > 0 && (
          <View className="flex-row flex-wrap gap-1 mt-1">
            {reactionEntries.map(([emoji, addrs]) => {
              const mine = !!myAddress && addrs.some((a) => a.toLowerCase() === myAddress);
              return (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    if (canReact) onToggleReaction(message.id, emoji);
                  }}
                  // Press and hold shows who reacted, even for people who can't react.
                  onLongPress={() => onShowReactors(message, emoji)}
                  delayLongPress={300}
                  style={[styles.reactionPill, mine && styles.reactionPillMine]}
                >
                  <ReactionGlyph messageId={message.id} emoji={emoji} addresses={addrs} me={myAddress} still={<InlineEmoji value={emoji} size={11} />} size={11} />
                  <RollingCount value={addrs.length} style={[styles.reactionCount, mine && { color: "#FFFFFF", fontWeight: "700" }]} />
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </Pressable>
    </View>
    </GestureDetector>
  );
  // Keep the choice controls outside the double-tap gesture for the message.
  if (!choices) return bubble;
  return (
    <View>
      {bubble}
      <CommunityChoices options={choices} language={i18n.language} address={myAddress}
        reactions={reactions} respond={canChoose ? emoji => onToggleReaction(message.id, emoji) : undefined} />
    </View>
  );
};

/**
 * One line of the list: the row, its swipe-to-reply wrapper and, on the first
 * unread line, the marker above it. Memoised, and every prop is either a value
 * or a handler that keeps its identity, so typing in the box, the slow-mode
 * countdown and a new message no longer re-render the lines already on screen.
 */
const ChatLine = memo(function ChatLine({
  onSwipeReply,
  swipeEnabled,
  unreadCount,
  ...row
}: ChatRowProps & {
  onSwipeReply: (message: CommunityChatMessage) => void;
  swipeEnabled: boolean;
  /** Set on the line the "Unread messages" marker sits above. */
  unreadCount: number | null;
}) {
  const line = (
    <SwipeToReply onReply={onSwipeReply} payload={row.message} enabled={swipeEnabled}>
      <ChatRow {...row} />
    </SwipeToReply>
  );
  if (unreadCount === null) return line;
  return (
    <View>
      <UnreadMarker count={unreadCount} />
      {line}
    </View>
  );
});

// ─── Panel ───────────────────────────────────────────────────────────────────

interface CommunityChatPanelProps {
  /** Public Chat keeps the second room mounted when switching tabs. */
  active?: boolean;
  community: Community;
  membership: CommunityMember | null | undefined;
  isMember: boolean;
  /** Joins the community: makes the "join to chat" bar a button. */
  onJoin?: () => void;
  joining?: boolean;
  /** A search result to open the chat on; `n` changes on every pick. */
  jumpTo?: { id: string; n: number } | null;
  /** Back to where the chat was opened from. "Mark unread from here" goes back too. */
  onLeave?: () => void;
  /** Chat tools opened from the top bar's + button (group page). */
  toolsOpen?: boolean;
  onToolsOpenChange?: (open: boolean) => void;
  /** Opens this chat's bubble colour picker, from the menu of your own message. */
  onBubbleColor?: () => void;
  /** Photos and words shared from another app, waiting in the box (libs/shared-in). */
  sharedIn?: string;
}

export function CommunityChatPanel({ active = true, community, membership, isMember, onJoin, joining, jumpTo, onLeave, toolsOpen, onToolsOpenChange, onBubbleColor, sharedIn }: CommunityChatPanelProps) {
  const { t, i18n } = useTranslation();
  const appTheme = useAppTheme();
  const [pinsOpen, setPinsOpen] = useState(false);
  const navigation = useNavigation<any>();
  const user = useUser() as any;
  const { showUserProfile } = useUserProfileSheet();

  // The reply box and the lines go up and down with the keys, frame by frame.
  const ride = useChatRide("community");
  const insets = useSafeAreaInsets();
  // The iOS action sheet presents outside the root SafeAreaView.

  const listRef = useRef<FlatList<CommunityChatMessage>>(null);
  const atBottomRef = useRef(true);
  const { follow: holdAtBottom, onVisibilityChange } = useMenuAutoFollow(listRef, atBottomRef);
  // "Jump to latest", as web's CommunityChat draws it: shown once the reader
  // has scrolled up, with a count of the messages that arrived since.
  const [showJump, setShowJump] = useState(false);
  const pendingUnread = useRef(new Set<string>());
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const myAddress = ((user?.walletAddress || user?.address || "") as string).toLowerCase();
  // Holder groups: re-read this member's balance when the chat opens, so a
  // top-up lets them talk again and a sale is caught before they type.
  useEffect(() => {
    if (!isMember || !myAddress || !holderGateOf(community)) return;
    if (membership?.role === "owner" || membership?.role === "admin") return;
    runHolderCheck(community.id, myAddress).catch(() => { /* the send guard still decides */ });
  }, [isMember, myAddress, community, membership?.role]);

  const abilities = useMemo(
    () => getCommunityAbilities(community, membership),
    [community, membership],
  );

  const {
    messages,
    pinnedMessage,
    pinnedMessages,
    isLoading,
    hasOlderMessages, isLoadingOlder, loadOlder, showMessage, showLatest, isHistoryWindow, error: historyError, refreshHistory,
    sendMessage,
    editMessage,
    deleteMessage,
    hideMessage,
    setPinned,
    addReaction,
    removeReaction,
  } = useCommunityChat(community.id, { isPrivate: community.is_private });
  const bubbleColor = useChatBubbleColor(roomChatId(community.id));
  const mineColor = bubbleColor ? CHAT_BUBBLE_HEX[bubbleColor] : null;

  const [editing, setEditing] = useState<CommunityChatMessage | null>(null);
  const [text, setText] = useDraftState(editing ? `community:${community.id}:edit:${editing.id}` : `community:${community.id}:composer`, editing?.content ?? "");
  // Tell the others "I'm typing" (Requests 627a12c9); the screen shows who.
  const typerAddress = String(user?.address || user?.walletAddress || "").toLowerCase();
  const announce = useAnnounceTyping(
    isMember && typerAddress ? community.id : null,
    typerAddress ? { address: typerAddress, name: personName(user) } : null,
  );
  const typedOnce = useRef(false);
  useEffect(() => {
    // A draft restored on open, or an edit, is not someone typing.
    if (!typedOnce.current) { typedOnce.current = true; return; }
    if (editing) return;
    announce.typing(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  // @mention typeahead. Handles were already parsed out of sent text for
  // notifications, but nothing suggested anyone while typing, so a mention
  // only landed if you already knew the handle exactly.
  // The people talking here come first, so tagging someone in the group is
  // one "@" and a tap rather than a search across everyone on Riftn.
  const mentionPool = useMemo(() => {
    const seen = new Set<string>();
    const pool: MentionUser[] = [];
    for (let i = messages.length - 1; i >= 0 && pool.length < 50; i--) {
      const m = messages[i];
      const handle = m.username?.trim();
      if (!handle || seen.has(handle.toLowerCase())) continue;
      if (myAddress && m.wallet_address?.toLowerCase() === myAddress) continue;
      seen.add(handle.toLowerCase());
      pool.push({
        username: handle,
        displayName: m.display_name || handle,
        avatarImageUrl: m.avatar_url || "",
        address: m.wallet_address,
        isFollowing: false,
      });
    }
    return pool;
  }, [messages, myAddress]);
  const mentions = useMentions(text, setText, mentionPool);
  // Translate and Enhance, the same two buttons Public Chat's bar carries.
  const translator = useComposeTranslate(text, setText, undefined, "chat");
  const [enhancing, setEnhancing] = useState(false);
  const handleEnhance = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || enhancing) return;
    setEnhancing(true);
    try {
      const res = await sendAIChat({
        messages: [
          {
            role: "user" as const,
            content: `Enhance this message to be more engaging, clear, and well-written while keeping the same meaning and tone. Return ONLY the enhanced message text, nothing else.\n\nMessage: ${trimmed}`,
          },
        ],
      });
      if (res?.response) setText(res.response.trim());
    } catch (e) {
      console.error("[CommunityChatPanel] enhance error", e);
    } finally {
      setEnhancing(false);
    }
  }, [text, enhancing, setText]);
  const [replyTo, setReplyTo] = useDraftState<CommunityChatMessage | null>(`community:${community.id}:reply`, null);
  const [cleanOnSend, setCleanOnSend] = useDraftState<boolean>(`community:${community.id}:clean`, false);
  const [sending, setSending] = useState(false);
  const messageMenu = useMessageMenu<HeldLine>();
  const holdLine = useCallback((held: HeldLine) => messageMenu.open({ ...held, inset: ride.rise.value }), [messageMenu, ride.rise]);
  const [reactorsFor, setReactorsFor] = useState<{ id: string; emoji: string } | null>(null);
  // Message whose full emoji picker is open. The action sheet closes first:
  // iOS will not stack a second modal on one that is still presenting.
  const [moreFor, setMoreFor] = useState<CommunityChatMessage | null>(null);
  const moreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (moreTimer.current) clearTimeout(moreTimer.current);
  }, []);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  /** The line being scrolled to, kept until it is drawn (handleScrollToIndexFailed). */
  const landing = useRef<{ id: string; viewPosition: number; tries: number } | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const [cooldown, setCooldown] = useState(0);

  const canPin = abilities.can("pin_messages");
  const canSendMedia = abilities.can("send_media");
  const [gifOpen, setGifOpen] = useState(false);
  const saveGifAction = useSaveGifAction();
  const inputRef = useRef<TextInput>(null);
  const keyboardSwap = useKeyboardSwap(inputRef);
  const gifPress = useMemo(() => keyboardSwap.pressProps(() => keyboardSwap.swapTo(() => setGifOpen(true))), [keyboardSwap]);
  const canDeleteAny = abilities.can("delete_messages");
  const canSend = isMember && !abilities.isMuted && abilities.can("send_messages");
  const readOnlyChannel = communityKindOf(community) === "channel" && !abilities.isOwner && !abilities.isAdmin;
  const canChoose = canRespondToChoices(canSend, readOnlyChannel, myAddress);

  const slowSeconds = community.slow_mode_seconds || 0;
  /** Owners and admins are exempt server-side, so only members see the hint. */
  const slowModeApplies = slowSeconds > 0 && abilities.role === "member";

  useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
      if (alertTimer.current) clearTimeout(alertTimer.current);
    },
    [],
  );

  // One tick per second; each decrement re-runs the effect.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const visibleMessages = useMemo(
    () =>
      messages.length > visibleCount ? messages.slice(messages.length - visibleCount) : messages,
    [messages, visibleCount],
  );

  // "Name joined" lines, slotted in by time. Only joins inside the loaded
  // window show, so scrolling back doesn't stack a wall of old joins on top.
  const joinLines = useCommunityJoinLines(community.id, myAddress, isMember);
  const listItems = useMemo(() => {
    if (!joinLines.length) return visibleMessages;
    const oldest = visibleMessages[0]?.created_at;
    // Reading an older stretch: nothing past its last message either.
    const newest = isHistoryWindow ? visibleMessages[visibleMessages.length - 1]?.created_at : undefined;
    const joins = joinLines
      .filter((j) => (!oldest || j.joinedAt >= oldest) && (!newest || j.joinedAt <= newest))
      .slice(0, oldest ? undefined : 10)
      .map(
        (j) =>
          ({
            id: `join:${j.wallet}`,
            community_id: community.id,
            wallet_address: j.wallet,
            username: null,
            display_name: j.name,
            avatar_url: null,
            badge_balance: null,
            content: "",
            message_type: JOIN_LINE_TYPE,
            image_url: null,
            reply_to_id: null,
            reactions: {},
            created_at: j.joinedAt,
            pinned_at: null,
            pinned_by: null,
            edited_at: null,
          }) as CommunityChatMessage,
      );
    if (!joins.length) return visibleMessages;
    return [...visibleMessages, ...joins].sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [visibleMessages, joinLines, community.id, isHistoryWindow]);

  // Runs after the window has grown, so the index is always in range.
  useEffect(() => {
    if (!pendingJump) return;
    const index = listItems.findIndex((m) => m.id === pendingJump);
    if (index >= 0) {
      landing.current = { id: pendingJump, viewPosition: 0.4, tries: 0 };
      try {
        listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.4 });
      } catch {
        // onScrollToIndexFailed picks it up
      }
    }
    if (index >= 0) setPendingJump(null);
  }, [pendingJump, listItems]);

  const jumpToMessage = useCallback(
    async (id: string) => {
      try {
        await showMessage(id);
        setFlashId(id);
        if (flashTimer.current) clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlashId(null), FLASH_MS);
        setVisibleCount(Math.max(messages.length, 50));
        atBottomRef.current = false;
        setPendingJump(id);
      } catch { toastError(t("common.failedToLoad")); }
    },
    [showMessage, messages.length, t],
  );

  // A message picked in the chat search (CommunityDetailScreen's header).
  const jumpRef = useRef(jumpToMessage);
  jumpRef.current = jumpToMessage;
  // What the rows get: jumpToMessage itself changes with every new message.
  const jumpFromRow = useCallback((id: string) => jumpRef.current(id), []);
  useEffect(() => {
    if (jumpTo?.id) void jumpRef.current(jumpTo.id);
  }, [jumpTo?.id, jumpTo?.n]);

  const loadEarlier = useCallback(async () => {
    if (isLoadingOlder) return;
    atBottomRef.current = false;
    try {
      if (visibleCount >= messages.length && !(await loadOlder())) return;
      setVisibleCount(c => c + PAGE);
    } catch { toastError(t("common.failedToLoad")); }
  }, [isLoadingOlder, visibleCount, messages.length, loadOlder, t]);

  // The same while the reader scrolls back, well before the top. Quiet when it
  // fails: the button is still there, and says so.
  const reading = useRef(false);
  const aheadOf = useRef({ line: "", at: 0 });
  const loadAhead = useRef(() => {});
  loadAhead.current = async () => {
    const line = visibleMessages[0]?.id;
    if (!line || (messages.length <= visibleCount && !hasOlderMessages)) return;
    // Once for every oldest line, and again later when that brought nothing.
    if (aheadOf.current.line === line && Date.now() - aheadOf.current.at < 2000) return;
    aheadOf.current = { line, at: Date.now() };
    // Room for the next lines, so what is still on its way joins when it lands.
    setVisibleCount(c => Math.min(c, messages.length) + PAGE);
    // The next page is read while there are still lines to show.
    if (isLoadingOlder || !hasOlderMessages || messages.length - visibleCount >= PAGE * 2) return;
    try { await loadOlder(); } catch {}
  };

  // Distance from the end and viewport height, for a smooth trip down.
  const fromBottomRef = useRef(0);
  const viewportHRef = useRef(0);
  const contentHRef = useRef(0);
  const scrollToBottom = useCallback(() => {
    landing.current = null;
    requestAnimationFrame(() => {
      // From far up an animated scroll crawls through unmeasured rows and
      // stutters: hop to just over a screen above the end, then glide.
      const lead = Math.round((viewportHRef.current || 600) * 1.25);
      if (fromBottomRef.current > lead && contentHRef.current) {
        listRef.current?.scrollToOffset({ offset: Math.max(0, contentHRef.current - viewportHRef.current - lead), animated: false });
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      } else {
        listRef.current?.scrollToEnd({ animated: true });
      }
    });
  }, []);

  // Counted from the old tail, not the length: the list is capped at 200, so
  // once it is full every new message pushes an old one out and the length
  // stops moving. Old tail gone (a full refetch) counts nothing, like web.
  const lastIdRef = useRef<string | null>(null);
  const lastMessageId = messages[messages.length - 1]?.id ?? null;
  useEffect(() => {
    const prev = lastIdRef.current;
    lastIdRef.current = lastMessageId;
    if (!prev || prev === lastMessageId || atBottomRef.current) return;
    const at = messages.findIndex((m) => m.id === prev);
    if (at < 0) return;
    for (const message of messages.slice(at + 1)) {
      if (message.wallet_address?.toLowerCase() === myAddress || message.message_type === "buy_alert" ||
          message.message_type === "admin_response" || (message as { send_state?: string }).send_state) continue;
      pendingUnread.current.add(message.id);
    }
    // Only a new tail is a new message; `messages` is read, not watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessageId]);

  const jumpToLatest = useCallback(async () => {
    try {
      await showLatest();
      // Folding the list back to one page mid-glide made it snap; only fold
      // when leaving an old history window.
      if (isHistoryWindow) setVisibleCount(PAGE);
      atBottomRef.current = true;
      setShowJump(false);
      scrollToBottom();
    } catch { toastError(t("common.failedToLoad")); }
  }, [showLatest, scrollToBottom, t, isHistoryWindow]);

  // ─── Where you left off ──────────────────────────────────────────────────
  // Saved on the server per chat (same spot as the website). The chat opens
  // on the first line you haven't seen, under an "Unread messages" line.
  const readSpot = useChatReadPosition(myAddress ? roomChatId(community.id) : null);
  const openedAtRef = useRef(Date.now());
  // "Mark unread from here": the chat goes bold in the list with the count
  // from this line, and the next open lands on it.
  const { update: updateChatPref } = useChatPrefs(!!myAddress);
  const markUnreadFrom = useCallback((msg: CommunityChatMessage) => {
    const spot = spotBefore({ id: msg.id, at: msg.created_at });
    if (!spot) return;
    const lines = messages.map((m) => ({
      id: m.id,
      mine: false,
      at: m.created_at,
      skip: !!(m as { send_state?: string }).send_state || m.message_type === "buy_alert" || m.message_type === "admin_response",
    }));
    readSpot.hold(spot);
    void updateChatPref(roomChatId(community.id), {
      unread: true,
      unreadFrom: { messageId: msg.id, at: new Date(msg.created_at).toISOString(), count: countFromLine(lines, msg.id) },
    });
    toastSuccess(t("msgMenu.markedUnread", { defaultValue: "Marked unread from here" }));
    onLeave?.();
  }, [messages, readSpot.hold, updateChatPref, community.id, t, onLeave]);
  const [unreadAnchor, setUnreadAnchor] = useState<UnreadAnchor | null>(null);
  const [readDecided, setReadDecided] = useState(false);
  const readSpotPagesRef = useRef(0);
  const readTrackingRef = useRef(false);
  const unreadPlacedRef = useRef(false);
  const [jumpCount] = useState(createUnreadJumpCount);
  // Seen only once it stands on the newest line, or on the first unread one.
  const { landed, moved: listMoved, land: showList } = useListLanding(
    !isLoading && (messages.length === 0 || readDecided),
    () => {
      if (!atBottomRef.current || fromBottomRef.current <= 12) return true;
      holdAtBottom();
      return false;
    },
  );
  const landedRef = useRef(landed);
  landedRef.current = landed;
  useEffect(() => {
    if (landed) setShowJump(fromBottomRef.current > 40);
  }, [landed]);
  const holdWhileLanding = useCallback(() => {
    holdAtBottom();
    listMoved();
  }, [holdAtBottom, listMoved]);
  // A short chat leaves space under its last line: that much of the keys can
  // rise before the lines have to move.
  const sizes = useRef({ list: 0, lines: 0 });
  const { setSpace } = ride;
  const onListLayout = useCallback((e: LayoutChangeEvent) => {
    sizes.current.list = e.nativeEvent.layout.height;
    setSpace(sizes.current.list - sizes.current.lines);
    holdWhileLanding();
  }, [holdWhileLanding, setSpace]);
  const onLinesSize = useCallback((_width: number, height: number) => {
    sizes.current.lines = height;
    setSpace(sizes.current.list - height);
    holdWhileLanding();
  }, [holdWhileLanding, setSpace]);
  const [unreadMarkerAbove, setUnreadMarkerAbove] = useState(false);
  const [unreadMarkerSeen, setUnreadMarkerSeen] = useState(false);
  useEffect(() => {
    if (readDecided || isLoading || !messages.length || !readSpot.ready) return;
    const decide = (anchor: UnreadAnchor | null) => {
      setReadDecided(true);
      setUnreadAnchor(anchor);
      if (anchor) {
        pendingUnread.current = new Set([...anchor.ids, ...pendingUnread.current]);
        atBottomRef.current = false;
        const index = messages.findIndex((m) => m.id === anchor.id);
        if (index >= 0) setVisibleCount((c) => Math.max(c, messages.length - index + 3));
      } else {
        readTrackingRef.current = true;
      }
    };
    if (!readSpot.opening || isHistoryWindow) { decide(null); return; }
    const lines = messages.map((m) => ({
      id: m.id,
      mine: !!myAddress && m.wallet_address?.toLowerCase() === myAddress,
      at: m.created_at,
      skip: !!(m as { send_state?: string }).send_state || m.message_type === "buy_alert" || m.message_type === "admin_response",
    }));
    const found = anchorFromReadSpot(lines, readSpot.opening, hasOlderMessages, openedAtRef.current);
    if (found.kind === "older") {
      if (readSpotPagesRef.current < MAX_READ_SPOT_PAGES) {
        if (!isLoadingOlder) {
          readSpotPagesRef.current += 1;
          loadOlder().catch(() => {});
        }
        return;
      }
      const theirs = lines.filter((l) => !l.mine && !l.skip);
      decide(theirs.length ? { id: theirs[0].id, ids: theirs.map((l) => l.id), count: theirs.length } : null);
      return;
    }
    decide(found.kind === "anchor" ? found.anchor : null);
  }, [readDecided, isLoading, messages, readSpot.ready, readSpot.opening, isHistoryWindow, hasOlderMessages, isLoadingOlder, loadOlder, myAddress]);

  // A copied message link to this community's chat: open on that line.
  useLinkedMessage(
    community.slug ? `community:${community.slug.toLowerCase()}` : null,
    !isLoading && messages.length > 0 && readDecided,
    async (id) => {
      unreadPlacedRef.current = true;
      setUnreadAnchor(null);
      await jumpRef.current(id);
      return true;
    },
  );


  // Land on the marker once its row is in the list: it sits at the top.
  useEffect(() => {
    if (!unreadAnchor || unreadPlacedRef.current) return;
    const index = listItems.findIndex((m) => m.id === unreadAnchor.id);
    if (index < 0) return;
    const timer = requestAnimationFrame(() => {
      if (unreadPlacedRef.current) return;
      unreadPlacedRef.current = true;
      landing.current = { id: unreadAnchor.id, viewPosition: 0, tries: 0 };
      try {
        listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
      } catch { /* onScrollToIndexFailed */ }
      setTimeout(() => { readTrackingRef.current = true; reportReadSpotRef.current(); }, 600);
    });
    return () => cancelAnimationFrame(timer);
  }, [unreadAnchor, listItems]);

  const listItemsRef = useRef(listItems);
  listItemsRef.current = listItems;
  const unreadAnchorRef = useRef(unreadAnchor);
  unreadAnchorRef.current = unreadAnchor;
  const visibleRangeRef = useRef<{ min: number; max: number } | null>(null);
  const reportReadSpotRef = useRef(() => {});
  reportReadSpotRef.current = () => {
    const range = visibleRangeRef.current;
    if (!range || !readTrackingRef.current) return;
    const list = listItemsRef.current;
    for (let i = range.max; i >= range.min; i--) {
      const m = list[i];
      if (!m || m.message_type === JOIN_LINE_TYPE || (m as { send_state?: string }).send_state) continue;
      readSpot.report(m.id, m.created_at);
      return;
    }
  };
  const rowIndex = useMemo(() => new Map(listItems.map((row, index) => [row.id, index] as const)), [listItems]);
  const rowIndexRef = useRef(rowIndex);
  rowIndexRef.current = rowIndex;
  const refreshUnreadJump = useCallback(() => {
    const range = visibleRangeRef.current;
    if (!range) return;
    const indices = rowIndexRef.current;
    const pending = pendingUnread.current;
    let below = 0;
    for (const id of pending) {
      const index = indices.get(id);
      if (index !== undefined && index > range.max) below++;
      else if (readTrackingRef.current) pending.delete(id);
    }
    jumpCount.set(atBottomRef.current ? 0 : below);
    const at = indices.get(unreadAnchorRef.current?.id ?? "") ?? -1;
    setUnreadMarkerAbove(at >= 0 && at < range.min);
    if (at >= range.min && at <= range.max) setUnreadMarkerSeen(true);
  }, [jumpCount]);
  useEffect(refreshUnreadJump, [rowIndex, unreadAnchor, refreshUnreadJump]);
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ index: number | null }> }) => {
    const idx = viewableItems.map((v) => v.index).filter((i): i is number => typeof i === "number");
    visibleRangeRef.current = idx.length ? { min: Math.min(...idx), max: Math.max(...idx) } : null;
    refreshUnreadJump();
    reportReadSpotRef.current();
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;
  const scrollToUnreadMarker = useCallback(() => {
    const anchor = unreadAnchorRef.current;
    if (!anchor) return;
    const index = listItemsRef.current.findIndex((m) => m.id === anchor.id);
    if (index < 0) return;
    atBottomRef.current = false;
    landing.current = { id: anchor.id, viewPosition: 0, tries: 0 };
    try {
      listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0 });
    } catch { /* onScrollToIndexFailed */ }
    setUnreadMarkerSeen(true);
  }, []);

  const handleSend = useCallback(async () => {
    const body = outgoing(text, cleanOnSend && !editing);
    if (!body || sending || text.length > MAX_LEN) return;
    if (!editing && /^\/admin\b/i.test(body)) {
      setSending(true);
      const term = await readTerm(community.id).catch(() => null);
      if (!term?.endsAt || Date.parse(term.endsAt) <= Date.parse(term.serverTime)) {
        setSending(false);
        toastInfo(term ? t('boost.ask', { defaultValue: 'Boost the group in About to use Assistant Replies' }) : t('boost.load', { defaultValue: 'Couldn’t load. Try again' }));
        return;
      }
    }
    // "catch me up" is never posted: the recap goes to your DMs instead.
    if (!editing && isMember && myAddress && isCatchUpCommand(body)) {
      setText.complete(text, "");
      void runCatchUp({ communityId: community.id, walletAddress: myAddress, text: body, t, lang: i18n.language, navigation });
      return;
    }
    setSending(true);
    try {
      if (editing) {
        await editMessage(editing.id, body);
        if (setText.complete(text, "")) {
          setEditing(current => current?.id === editing.id ? null : current);
          mentions.reset();
        }
      } else {
        await sendMessage(body, replyTo?.id);
        if (myAddress) shareTargetUsed(groupShareTarget(community, String(myAddress).toLowerCase()));
        if (setText.complete(text, "")) {
          mentions.reset();
          setReplyTo.complete(replyTo, null);
        }
        atBottomRef.current = true;
        scrollToBottom();
        // Feedback only — the server enforces slow mode on its own.
        if (slowModeApplies) setCooldown(slowSeconds);
        // "/admin <question>" asks the group's AI Admin, same as web. The line
        // is stored first; the function checks it is there before answering.
        const asked = /^\/admin\b\s*([\s\S]*)$/i.exec(body);
        if (asked) {
          const prompt = asked[1].trim();
          if (prompt) {
            void askAiAdmin(community.id, prompt).catch(() =>
              toastError(t("communities.chatPanel.aiAdminFailed", { defaultValue: "AI Admin didn't answer" })),
            );
          }
        }
      }
    } catch {
      // the hook already toasted
    } finally {
      setSending(false);
    }
  }, [text,
    sending,
    editing,
    mentions,
    editMessage,
    sendMessage,
    replyTo,
    scrollToBottom,
    slowModeApplies,
    slowSeconds, setText, setReplyTo, community.id, t, i18n.language, isMember, myAddress, navigation, cleanOnSend]);

  const mediaScope = JSON.stringify([community.id, myAddress]);
  type Selection = { scope: string } & (
    | { type: "image"; asset: PickedPhoto; rest?: PickedPhoto[] }
    | { type: "gif"; url: string }
  );
  const [selection, setPendingMedia] = useState<Selection | null>(null);
  const pendingMedia = selection?.scope === mediaScope && canSendMedia && !editing ? selection : null;
  const mediaSending = useRef(false);
  useEffect(() => {
    if (!pendingMedia && selection) setPendingMedia(null);
  }, [pendingMedia, selection]);

  const sendMedia = useCallback(async (type: "gif" | "voice" | "image" | "video_note", url: string, caption = "") => {
    setSending(true);
    try {
      await sendMessage(type === "voice" || type === "video_note" ? url : caption, replyTo?.id, { type, url });
      setReplyTo.complete(replyTo, null);
      atBottomRef.current = true;
      scrollToBottom();
      if (slowModeApplies) setCooldown(slowSeconds);
      return true;
    } catch {
      return false; // the hook already toasted
    } finally {
      setSending(false);
    }
  }, [sendMessage, replyTo, setReplyTo, scrollToBottom, slowModeApplies, slowSeconds]);

  const giftsOn = useAppTokensEnabled();
  const [giftOpen, setGiftOpen] = useState(false);
  const postGift = async (line: string) => {
    await sendMessage(line, undefined, { type: GROUP_GIFT_MESSAGE_TYPE });
    atBottomRef.current = true;
    scrollToBottom();
    if (slowModeApplies) setCooldown(slowSeconds);
  };

  const handleVoiceDone = useCallback(async (result: VoiceNoteResult) => {
    if (!myAddress) return;
    setSending(true);
    try {
      // dm-upload-media takes audio/mp4 for the m4a the recorder writes.
      const mime = /m4a|aac|mp4/i.test(result.mimeType || "") || !result.mimeType ? "audio/mp4" : result.mimeType;
      const name = result.uri.split("/").pop() || `voice-${Date.now()}.m4a`;
      const { url } = await uploadLiveChatImage(result.uri, mime, name, myAddress);
      await sendMedia("voice", url);
    } catch (e: any) {
      toastError(e?.message || t("liveChat.voiceUploadFailed"));
      setSending(false);
    }
  }, [myAddress, sendMedia, t]);

  const handlePickPhoto = useCallback(async () => {
    if (!myAddress) return;
    await runWithPermissions(["photos"], async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        // iPhone photos come back as JPEG rather than HEIC.
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset) return;
      if (asset.fileSize && asset.fileSize > PHOTO_MAX_BYTES) {
        toastError(t("communities.chatPanel.photoTooLarge", { defaultValue: "Image must be less than 10MB" }));
        return;
      }
      setPendingMedia({ scope: mediaScope, type: "image", asset });
    });
  }, [myAddress, mediaScope, t]);

  // Shared from another app: photos and words wait here until Send.
  useEffect(() => {
    if (!isMember || !myAddress) return;
    const share = takeShare(sharedIn);
    if (!share) return;
    if (share.text) {
      const words = share.text;
      setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${words}` : words).slice(0, MAX_LEN));
    }
    const photos = share.files.filter((f) => f.kind === "image");
    if (!photos.length) return;
    void (async () => {
      const ready: PickedPhoto[] = [];
      for (const f of photos) {
        const out = await shrinkPickedPhoto<PickedPhoto>({ uri: f.uri, mimeType: f.mimeType, fileName: f.name, fileSize: f.size });
        if (out.fileSize && out.fileSize > PHOTO_MAX_BYTES) {
          toastError(t("communities.chatPanel.photoTooLarge", { defaultValue: "Image must be less than 10MB" }));
          continue;
        }
        ready.push(out);
      }
      if (ready.length) setPendingMedia({ scope: mediaScope, type: "image", asset: ready[0], rest: ready.slice(1) });
    })();
  }, [sharedIn, isMember, myAddress, mediaScope, setText, t]);

  const sendPendingMedia = async (item: Selection) => {
    if (mediaSending.current || sending || cooldown > 0 || !canSend || !canSendMedia ||
        !myAddress || editing || item.scope !== mediaScope || text.length > MAX_LEN) return;
    mediaSending.current = true;
    setSending(true);
    try {
      if (item.type === "gif") {
        if (!await sendMedia("gif", item.url)) return;
      } else {
        const { asset } = item;
        const mime = asset.mimeType && /^image\/(jpeg|png|gif|webp)$/i.test(asset.mimeType) ? asset.mimeType : "image/jpeg";
        const name = asset.fileName || asset.uri.split("/").pop() || `photo-${Date.now()}.jpg`;
        const caption = outgoing(text, cleanOnSend);
        const { url } = await uploadLiveChatImage(asset.uri, mime, name, myAddress);
        if (!await sendMedia("image", url, caption)) return;
        if (caption) setText.complete(text, "");
        // Several shared photos go one after another; whatever is left after a
        // failure (or a slow mode wait) stays in the box for the next Send.
        let rest = item.rest ?? [];
        while (rest.length) {
          const left: Selection = { ...item, asset: rest[0], rest: rest.slice(1) };
          setPendingMedia(left);
          if (slowModeApplies) return;
          const next = rest[0];
          const nextMime = next.mimeType && /^image\/(jpeg|png|gif|webp)$/i.test(next.mimeType) ? next.mimeType : "image/jpeg";
          const nextName = next.fileName || next.uri.split("/").pop() || `photo-${Date.now()}.jpg`;
          const up = await uploadLiveChatImage(next.uri, nextMime, nextName, myAddress);
          if (!await sendMedia("image", up.url)) return;
          rest = rest.slice(1);
        }
        if (item.rest?.length) { setPendingMedia(null); return; }
      }
      setPendingMedia(current => current === item ? null : current);
    } catch (e: any) {
      toastError(e?.message || t("liveChat.attachFailed"));
    } finally {
      mediaSending.current = false;
      setSending(false);
    }
  };

  const recorder = useVoiceRecorder({ onRecordingComplete: handleVoiceDone, onCancel: () => {}, holdAtLimit: true });

  // Round video notes: uploaded like a voice note, posted as a video_note line.
  const handleVideoNoteDone = useCallback(async (uri: string) => {
    if (!myAddress) return;
    setSending(true);
    try {
      const mov = /\.mov$/i.test(uri);
      const name = uri.split("/").pop() || `video-note-${Date.now()}.${mov ? "mov" : "mp4"}`;
      const { url } = await uploadLiveChatImage(uri, mov ? "video/quicktime" : "video/mp4", name, myAddress);
      await sendMedia("video_note", url);
    } catch (e: any) {
      toastError(e?.message || t("dm.videoNoteFailedSend", { defaultValue: "Couldn't send the video note" }));
      setSending(false);
    }
  }, [myAddress, sendMedia, t]);
  const videoNote = useVideoNoteRecorder(handleVideoNoteDone);
  const [noteMode, toggleNoteMode] = useNoteMode();
  const noteHold = useRef<{ kind: "voice" | "video"; locked: boolean } | null>(null);
  const [noteHeld, setNoteHeld] = useState(false);
  useEffect(() => {
    if (!recorder.isRecording && !recorder.isStopping && !videoNote.active) { noteHold.current = null; setNoteHeld(false); }
  }, [recorder.isRecording, recorder.isStopping, videoNote.active]);
  const noteGesture = useMemo<NoteGesture>(() => ({
    mode: noteMode,
    onToggle: () => {
      const next = toggleNoteMode();
      toastInfo(next === "video"
        ? t("dm.videoNoteMode", { defaultValue: "Video note: hold to record" })
        : t("dm.voiceNoteMode", { defaultValue: "Voice note: hold to record" }));
    },
    onHoldStart: () => {
      noteHold.current = { kind: noteMode, locked: false };
      setNoteHeld(true);
      if (noteMode === "video") void videoNote.begin();
      else void recorder.startRecording();
    },
    onHoldEnd: () => {
      const held = noteHold.current;
      noteHold.current = null;
      setNoteHeld(false);
      if (!held) return;
      if (held.kind === "video") videoNote.stop(true);
      else void recorder.stopRecording();
    },
    onLock: () => {
      if (noteHold.current) noteHold.current.locked = true;
      setNoteHeld(false);
      if (noteHold.current?.kind === "video") videoNote.lock();
    },
    onCancel: () => {
      const held = noteHold.current;
      noteHold.current = null;
      setNoteHeld(false);
      if (!held) return;
      if (held.kind === "video") videoNote.stop(false);
      else void recorder.cancelRecording();
    },
  }), [noteMode, toggleNoteMode, videoNote, recorder, t]);
  const noteHandlers = useNoteHold(noteGesture, sending || cooldown > 0);

  // Read through a ref so this keeps its identity when a message arrives; it
  // is handed to every row.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const handleToggleReaction = useCallback(
    (id: string, emoji: string) => {
      const msg = messagesRef.current.find((m) => m.id === id);
      const mine = msg?.reactions?.[emoji]?.some((a) => a.toLowerCase() === myAddress);
      if (mine) void removeReaction(id, emoji);
      else void addReaction(id, emoji);
    },
    [myAddress, addReaction, removeReaction],
  );

  const handleShowReactors = useCallback(
    (message: CommunityChatMessage, emoji: string) => setReactorsFor({ id: message.id, emoji }),
    [],
  );
  // Read live from messages so the sheet follows realtime reaction changes.
  const reactorsMessage = reactorsFor ? messages.find((m) => m.id === reactorsFor.id) : undefined;

  const showProfile = useCallback(
    (identifier: string) => showUserProfile(identifier, { source: "community-chat" }),
    [showUserProfile],
  );
  // An owner or an admin who may restrict members gets that member's actions
  // (mute, ban, remove…) from a tap on their name; everyone else, the profile.
  const [memberActions, setMemberActions] = useState<CommunityMember | null>(null);
  const canRestrictMembers = abilities.isOwner || abilities.can("restrict_members");
  const handleOpenProfile = useCallback(
    (identifier: string, wallet?: string) => {
      if (!canRestrictMembers || !wallet || !myAddress || wallet.toLowerCase() === myAddress) {
        showProfile(identifier);
        return;
      }
      getCommunityMemberRow(community.id, wallet, myAddress)
        .then((row) => {
          if (row && canTargetMember(abilities, myAddress, row)) setMemberActions(row);
          else showProfile(identifier);
        })
        .catch(() => showProfile(identifier));
    },
    [canRestrictMembers, myAddress, community.id, abilities, showProfile],
  );

  // Like Telegram: your own message (or anyone's, for a moderator) can go for
  // everyone; any message can be deleted just for you.
  const [deleteReq, setDeleteReq] = useState<DeleteRequest | null>(null);
  const confirmDelete = useCallback(
    (message: CommunityChatMessage) => {
      const mine = !!myAddress && message.wallet_address?.toLowerCase() === myAddress;
      if (alertTimer.current) clearTimeout(alertTimer.current);
      // Let the action sheet finish leaving first.
      alertTimer.current = setTimeout(() => {
        setDeleteReq(resolveDelete({
          count: 1,
          canDeleteForEveryone: mine || canDeleteAny,
          onDelete: (scope) => { void (scope === "everyone" ? deleteMessage(message.id) : hideMessage(message.id)); },
        }));
      }, ALERT_DELAY_MS);
    },
    [deleteMessage, hideMessage, myAddress, canDeleteAny],
  );

  // Swipe a line sideways to reply, like Public Chat and DMs.
  const handleSwipeReply = useCallback((message: CommunityChatMessage) => {
    setEditing(null);
    setReplyTo(message);
    inputRef.current?.focus();
  }, [setReplyTo]);

  const { buyBotHidden } = useAppPrefs();
  // The first line of each day carries the day, as in private chats.
  const dayStarts = useMemo(() => {
    const starts = new Set<string>();
    let day = "";
    for (const row of listItems) {
      const key = chatDayKey(row.created_at);
      if (key !== day) starts.add(row.id);
      day = key;
    }
    return starts;
  }, [listItems]);
  const renderLine = useCallback(
    ({ item }: { item: CommunityChatMessage }) => {
      // Buy bot posts carry the trade as JSON: draw the card web draws. The
      // iPhone app shows no token trades (App Store 3.1.1).
      if (String(item.message_type) === "group_boost") {
        const parts = /^(.+) boosted the group for (\d+) months?$/.exec(item.content);
        return <Text style={[styles.joinLine,{textAlign:"center"}]}>
          {parts ? t("boost.announcement", { name: parts[1], count: Number(parts[2]) }) : item.content}
        </Text>;
      }
      if (item.message_type === JOIN_LINE_TYPE) {
        return (
          <Text style={styles.joinLine} numberOfLines={1}>
            {t("communities.chatPanel.joined", { defaultValue: "{{name}} joined", name: item.display_name })}
          </Text>
        );
      }
      if (item.message_type === "buy_alert" && (IS_APP_STORE_BUILD || buyBotHidden)) return null;
      const buy = item.message_type === "buy_alert" ? parseBuyAlert(item.content) : null;
      if (buy) return <BuyAlertCard data={buy} time={formatClock(new Date(item.created_at))} />;
      return (
        <ChatLine
          message={item}
          myAddress={myAddress}
          flashing={flashId === item.id}
          canReact={canSend}
          canChoose={canChoose}
          onLongPress={holdLine}
          onToggleReaction={handleToggleReaction}
          onShowReactors={handleShowReactors}
          onOpenProfile={handleOpenProfile}
          onJumpToMessage={jumpFromRow}
          isMember={isMember}
          mineColor={mineColor}
          onSwipeReply={handleSwipeReply}
          swipeEnabled={isMember}
          unreadCount={unreadAnchor?.id === item.id ? unreadAnchor.count : null}
        />
      );
    },
    [t, myAddress, flashId, canSend, canChoose, isMember, holdLine, handleSwipeReply, handleToggleReaction, handleShowReactors, handleOpenProfile, jumpFromRow, unreadAnchor, mineColor, buyBotHidden],
  );
  const renderItem = useCallback(({ item }: { item: CommunityChatMessage }) => {
    const line = renderLine({ item });
    return dayStarts.has(item.id) ? <View><ChatDayPill iso={item.created_at} />{line}</View> : line;
  }, [renderLine, dayStarts]);

  // The list's handlers and header keep their identity between renders, so the
  // panel re-rendering (a keystroke, the countdown, the jump button showing)
  // leaves the FlatList alone. They only touch refs and state setters.
  const handleListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const fromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
    fromBottomRef.current = fromBottom;
    viewportHRef.current = layoutMeasurement.height;
    contentHRef.current = contentSize.height;
    // On the way to its opening spot it is not the reader who scrolled up.
    if (!landedRef.current) {
      listMoved();
      return;
    }
    if (reading.current && contentOffset.y < layoutMeasurement.height * FEED_PAGE_LEAD) loadAhead.current();
    const wasAtBottom = atBottomRef.current;
    atBottomRef.current = fromBottom <= 12;
    if (wasAtBottom && !atBottomRef.current) refreshUnreadJump();
    setShowJump(fromBottom > 40);
    if (atBottomRef.current && readTrackingRef.current) {
      pendingUnread.current.clear();
      jumpCount.set(0);
    }
  }, [jumpCount, refreshUnreadJump, listMoved]);
  const takeScrollControl = useCallback(() => {
    messageMenu.close();
    showList();
    landing.current = null;
    unreadPlacedRef.current = true;
    readTrackingRef.current = true;
    setReadDecided(true);
    reading.current = true;
  }, [messageMenu, showList]);
  const panelEvents = usePanelScrollEvents({ onScrollBeginDrag: takeScrollControl }, active);
  const handleScrollToIndexFailed = useCallback((info: { index: number; averageItemLength: number }) => {
    // The row is not drawn yet: hop near it, then land on it once it is.
    const target = landing.current;
    if (!target || target.tries >= 4) return;
    target.tries += 1;
    listRef.current?.scrollToOffset({
      offset: Math.max(0, info.averageItemLength * info.index - viewportHRef.current * target.viewPosition),
      animated: false,
    });
    setTimeout(() => {
      if (landing.current !== target) return;
      const index = listItemsRef.current.findIndex((m) => m.id === target.id);
      if (index < 0) return;
      try {
        listRef.current?.scrollToIndex({ index, animated: false, viewPosition: target.viewPosition });
      } catch { /* stay near it */ }
    }, 80);
  }, []);
  const hasEarlier = messages.length > visibleMessages.length || hasOlderMessages;
  const listHeader = useMemo(
    () =>
      hasEarlier ? (
        <Pressable
          style={styles.showMore}
          onPress={() => void loadEarlier()}
          disabled={isLoadingOlder}
          accessibilityRole="button"
          accessibilityState={{ busy: isLoadingOlder, disabled: isLoadingOlder }}
        >
          <Text style={styles.showMoreText}>
            {t("communities.chatPanel.showEarlier", { defaultValue: "Show earlier messages" })}
          </Text>
        </Pressable>
      ) : null,
    [hasEarlier, isLoadingOlder, loadEarlier, t],
  );
  const listEmpty = useMemo(
    () => (
      <View style={styles.center}>
        <EmptyArt icon="messages" />
        <Text style={styles.dim}>
          {t("communities.noMessagesYet", { defaultValue: "No messages yet" })}
        </Text>
      </View>
    ),
    [t],
  );

  // ── composer state, in the order the server checks them ──
  const mutedCopy = isForever(abilities.mutedUntil)
    ? t("communities.chatPanel.muted", { defaultValue: "You are muted" })
    : t("communities.chatPanel.mutedUntil", {
        defaultValue: "You are muted until {{date}}",
        date: abilities.mutedUntil ? formatWhen(abilities.mutedUntil) : "",
      });

  const membershipPending = !isMember && membership === undefined;
  const composerNotice = !isMember
    ? t("communities.joinToChat", { defaultValue: "Join this community to chat" })
    : readOnlyChannel
      ? t("communities.newChat.adminsOnly", { defaultValue: "Only admins post in this channel." })
    : abilities.isMuted
      ? mutedCopy
      : !abilities.can("send_messages")
        ? t("communities.chatPanel.postingDisabled", {
            defaultValue: "Posting is disabled for members here",
          })
        : null;

  const noticeIcon: IconName = !isMember ? "Users" : readOnlyChannel ? ("Megaphone" as IconName) : abilities.isMuted ? "MicOff" : "Lock";

  const tooLong = text.length > MAX_LEN;
  const showMic = canSendMedia && !editing && !pendingMedia && !text.trim() && !sending && !(cooldown > 0);
  const sendDisabled = (!pendingMedia && !text.trim()) || tooLong || sending || cooldown > 0;

  const pinItems = pinnedMessages.map((m) => ({
    id: m.id,
    pinned_at: m.pinned_at,
    pinned_by: m.pinned_by,
    message_type: m.message_type,
    image_url: m.image_url,
    reactionCount: Object.values(m.reactions ?? {}).reduce((n, who) => n + (who as string[]).length, 0),
    sender: m.display_name || m.username || shortWallet(m.wallet_address) || t("communities.chatPanel.anon", { defaultValue: "Anon" }),
    preview: chatBodyText(m).trim() || t("communities.chatPanel.mediaMessage", { defaultValue: "Media" }),
  }));

  return (
    <View style={styles.root}>
      {!!pinnedMessage && (
        <CommunityPinBar
          pins={pinItems}
          colors={appTheme.colors}
          canUnpin={canPin}
          onJump={(id) => jumpToMessage(id)}
          onUnpin={(id) => void setPinned(id, false)}
          onOpenList={() => setPinsOpen(true)}
        />
      )}
      <CommunityPinsSheet visible={pinsOpen} onClose={() => setPinsOpen(false)} items={pinItems} onJump={(id) => jumpToMessage(id)} />

      {historyError ? (
        <Pressable onPress={() => void refreshHistory()} style={styles.showMore} accessibilityRole="button">
          <Text style={styles.showMoreText}>{t("common.failedToLoad")} · {t("common.retry")}</Text>
        </Pressable>
      ) : null}
      {isLoading ? (
        <View style={{ flex: 1 }}>
          <ChatLinesSkeleton />
        </View>
      ) : (
        // Clips the lines where they ride up under the bar.
        <View style={styles.clip}>
        <Animated.View style={[styles.root, ride.lines]}>
        <ReactionArrivalScope style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          // "Show earlier messages" prepends a page; without this the list jumped
          // to the top of the new page instead of holding the reader in place.
          maintainVisibleContentPosition={KEEP_POSITION}
          data={listItems}
          keyExtractor={messageKey}
          renderItem={wallRows(renderItem, "community-chat")}
          contentContainerStyle={listItems.length === 0 ? styles.listEmpty : styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          initialNumToRender={20}
          {...communityListWindow}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onScroll={handleListScroll}
          {...panelEvents}
          scrollEventThrottle={16}
          onContentSizeChange={onLinesSize}
          // A list that is not inverted keeps its top in place when it gets
          // shorter (a reply bar, the opened tools), so the newest messages
          // slid under the reply box: hold the reader on the latest one.
          onLayout={onListLayout}
          style={landed ? undefined : styles.landing}
          onScrollToIndexFailed={handleScrollToIndexFailed}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
        />
        {landed || messages.length === 0 ? null : (
          <View style={StyleSheet.absoluteFill} pointerEvents="none"><ChatLinesSkeleton /></View>
        )}
        {(() => {
          // Same control as DMs: up to the unread line until it has been seen,
          // then down to the newest, with the unread lines still below.
          const up = !!unreadAnchor && !unreadMarkerSeen && unreadMarkerAbove;
          const show = landed && (up || showJump || isHistoryWindow);
          return (
            <View style={styles.jumpWrap} pointerEvents="box-none">
              <ThreadJumpButton
                show={show}
                up={up}
                counter={jumpCount}
                hideCount={false}
                showIfUnread
                onPress={up ? scrollToUnreadMarker : () => void jumpToLatest()}
              />
            </View>
          );
        })()}
        </ReactionArrivalScope>
        </Animated.View>
        </View>
      )}

      <Animated.View style={ride.composer}>
      {!!replyTo && !editing && (
        <View style={styles.contextBar}>
          <Icon name="Reply" size={13} color="#FFFFFF" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.contextName} numberOfLines={1}>
              {replyTo.display_name ||
                replyTo.username ||
                shortWallet(replyTo.wallet_address) ||
                t("communities.chatPanel.anon", { defaultValue: "Anon" })}
            </Text>
            <Text style={styles.contextBody} numberOfLines={1}>
              {chatBodyText(replyTo) ||
                t("communities.chatPanel.mediaMessage", { defaultValue: "Media" })}
            </Text>
          </View>
          {replyTo.message_type === "text" && !!replyTo.content?.trim() && (
            <Pressable accessibilityRole="button" style={{ padding: 10, marginRight: 8 }} onPress={() => {
              const next = quoteDraft(text, replyTo.display_name || replyTo.username || "", replyTo.content || "");
              if (!next) return toastInfo(toolCopy(i18n.language).long);
              setText(next);
              setReplyTo.complete(replyTo, null);
              mentions.reset();
              inputRef.current?.focus();
            }}>
              <Text style={styles.contextName}>{roomLabels(i18n.language).quote}</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => setReplyTo.complete(replyTo, null)}
            hitSlop={15}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel", { defaultValue: "Cancel" })}
          >
            <Icon name="X" size={14} color="#808089" />
          </Pressable>
        </View>
      )}

      {!!editing && (
        <View style={styles.contextBar}>
          <Icon name="Pencil" size={13} color="#FFFFFF" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.contextName} numberOfLines={1}>
              {t("communities.chatPanel.editingMessage", { defaultValue: "Editing message" })}
            </Text>
            <Text style={styles.contextBody} numberOfLines={1}>
              {editing.content}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setEditing(null);
              setText.clear();
            }}
            hitSlop={15}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel", { defaultValue: "Cancel" })}
          >
            <Icon name="X" size={14} color="#808089" />
          </Pressable>
        </View>
      )}

      {slowModeApplies && !composerNotice && (
        <Text style={styles.slowModeLine}>
          {t("communities.chatPanel.slowMode", {
            defaultValue: "Slow mode: one message every {{interval}}",
            interval: humaniseInterval(slowSeconds),
          })}
        </Text>
      )}

      {/* No insets.bottom pad here, at rest or otherwise: the root SafeAreaView
          above the navigator already ends this panel above the home indicator,
          and paying it again floated the composer a full band too high. */}
      <MentionSuggestions
        visible={mentions.showSuggestions}
        suggestions={mentions.suggestions}
        onSelect={mentions.selectMention}
        loading={mentions.loading}
      />

      <View
        ref={ride.ref}
        collapsable={false}
        style={[styles.composer, { paddingBottom: 8 }]}
      >
        {membershipPending ? (
          // Same height as the join row, empty: shown only while we still
          // don't know if you're in, so "Join" never flashes at a member.
          <View style={[styles.noticeRow, styles.noticePending]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Text style={[styles.noticeText, { opacity: 0 }]}> </Text>
          </View>
        ) : composerNotice ? (
          !isMember && onJoin && membership?.status !== "pending" ? (
            <Pressable
              style={[styles.noticeRow, joining && { opacity: 0.5 }]}
              onPress={onJoin}
              disabled={joining}
              accessibilityRole="button"
              accessibilityLabel={composerNotice}
            >
              <Icon name={noticeIcon} size={14} color="#808089" />
              <Text style={styles.noticeText}>{composerNotice}</Text>
            </Pressable>
          ) : (
            <View style={styles.noticeRow}>
              <Icon name={noticeIcon} size={14} color="#808089" />
              <Text style={styles.noticeText}>{composerNotice}</Text>
            </View>
          )
        ) : (recorder.isRecording || recorder.isStopping) && !noteHold.current ? (
          <View style={{ flex: 1, paddingHorizontal: 12 }}>
            <VoiceNoteRecordingOverlay recorder={recorder} />
          </View>
        ) : (
          // Public Chat's bar: the words on top, one row of buttons under
          // them (emoji/GIF, photo, voice, translate, enhance, send).
          <View style={{ flex: 1 }} testID="community-chat-bar">
            {!editing && !sending && !enhancing && (
              <CommunityChatTools key={community.id + ":" + myAddress} room={community.id} language={i18n.language}
                open={toolsOpen} onOpenChange={onToolsOpenChange}
                cleanOnSend={cleanOnSend} toggleCleaning={() => setCleanOnSend(!cleanOnSend)}
                clearReply={() => setReplyTo.complete(replyTo, null)}
                source={replyTo?.message_type === 'text' && replyTo.content?.trim() ? {
                  text: replyTo.content, author: replyTo.display_name || replyTo.username || '',
                  link: publicRoom(community) && community.slug && canLinkMessage(replyTo.id)
                    ? chatMessageLink({ kind: 'community', slug: community.slug }, replyTo.id) : '',
                } : null}
                draft={text} change={value => { setText(value); mentions.reset(); }} />
            )}
            {pendingMedia && (
              <View style={{ flexDirection: "row", alignItems: "center", padding: 4 }}>
                <Image
                  source={{ uri: pendingMedia.type === "image" ? pendingMedia.asset.uri : pendingMedia.url }}
                  style={{ width: 80, height: 72, borderRadius: 8 }}
                  contentFit="contain"
                  accessibilityLabel={pendingMedia.type === "image" ? t("liveChat.attachPhoto") : "GIF"}
                />
                {pendingMedia.type === "image" && pendingMedia.rest?.length ? (
                  <Text style={styles.moreMedia}>{`+${pendingMedia.rest.length}`}</Text>
                ) : null}
                <Pressable
                  onPress={() => setPendingMedia(null)}
                  disabled={sending}
                  style={styles.mediaBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.cancel", { defaultValue: "Cancel" })}
                >
                  <Icon name="X" size={20} color={COMPOSER_ICON} />
                </Pressable>
              </View>
            )}
            {tooLong && <Text style={styles.cooldownText}>{toolCopy(i18n.language).long}</Text>}
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={(v) => {
                const gif = canSendMedia && !editing && !sending && cooldown <= 0 ? pastedGif(text, v) : null;
                if (gif) { setPendingMedia({ scope: mediaScope, type: "gif", url: gif }); return; }
                if (v.length <= MAX_LEN) mentions.handleChangeText(v);
              }}
              onSelectionChange={mentions.handleSelectionChange}
              placeholder={t("communities.typeMessage", { defaultValue: "Type a message" })}
              placeholderTextColor="#8B8D90"
              style={styles.input}
              multiline
              maxLength={MAX_LEN}
              editable={!enhancing}
            />
            <View style={styles.composerRow}>
              {canSendMedia && !editing ? (
                <>
                  <Pressable
                    {...gifPress}
                    disabled={sending || cooldown > 0}
                    style={styles.mediaBtn}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={t("liveChat.attachGif")}
                  >
                    <Icon name="Smile" size={20} color={COMPOSER_ICON} />
                  </Pressable>
                  <Pressable
                    onPress={() => void handlePickPhoto()}
                    disabled={sending || cooldown > 0}
                    style={styles.mediaBtn}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={t("liveChat.attachPhoto")}
                    testID="community-chat-photo"
                  >
                    <Icon name="Image" size={20} color={COMPOSER_ICON} />
                  </Pressable>
                </>
              ) : null}
              {giftsOn && !editing && (
                <Pressable
                  onPress={() => setGiftOpen(true)}
                  disabled={sending || cooldown > 0}
                  style={styles.mediaBtn}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={t("groupGift.title", { defaultValue: "Gift for the group" })}
                  testID="group-gift-open"
                >
                  <Icon name="Gift" size={20} color={COMPOSER_ICON} />
                </Pressable>
              )}
              <Pressable
                onPress={() => void translator.translate()}
                onLongPress={translator.openPicker}
                disabled={translator.busy || !text.trim()}
                style={styles.mediaBtn}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("common.translate")}
              >
                {translator.busy ? <ActivityIndicator size="small" color={COMPOSER_ACTIVE} /> : <Icon name="Languages" size={20} color={text.trim() ? COMPOSER_ICON : COMPOSER_ICON_OFF} />}
              </Pressable>
              <Pressable
                onPress={() => void handleEnhance()}
                disabled={!text.trim() || enhancing}
                style={styles.mediaBtn}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("liveChat.enhanceMessage")}
                accessibilityState={{ disabled: !text.trim() || enhancing }}
              >
                {enhancing ? <ActivityIndicator size="small" color={COMPOSER_ACTIVE} /> : <Icon name="Sparkles" size={22} color={text.trim() ? COMPOSER_ACTIVE : COMPOSER_ICON_OFF} />}
              </Pressable>
              {/* One place for both: the mic while the box is empty, Send as soon as
                  there is something to send. */}
              {showMic ? (
                <View
                  {...noteHandlers}
                  style={styles.mediaBtn}
                  hitSlop={6}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={noteMode === "video"
                    ? t("dm.videoNoteButton", { defaultValue: "Video note. Hold to record, tap for voice" })
                    : t("dm.voiceNoteButton", { defaultValue: "Voice note. Hold to record, tap for video" })}
                >
                  <Icon name={noteMode === "video" ? "Video" : "Mic"} size={22} color={COMPOSER_ICON} />
                </View>
              ) : (
                <Pressable
                  onPress={() => void (pendingMedia ? sendPendingMedia(pendingMedia) : handleSend())}
                  disabled={sendDisabled}
                  style={styles.mediaBtn}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t("dm.sendMessage")}
                  accessibilityState={{ disabled: sendDisabled }}
                >
                  {sending ? (
                    <ActivityIndicator size="small" color={COMPOSER_ACTIVE} />
                  ) : cooldown > 0 ? (
                    <Text style={styles.cooldownText}>{mmss(cooldown)}</Text>
                  ) : (
                    <Icon name={editing ? "Check" : "Send"} size={22} color={sendDisabled ? COMPOSER_ICON_OFF : COMPOSER_ACTIVE} />
                  )}
                </Pressable>
              )}
            </View>
          </View>
        )}
        {(recorder.isRecording || recorder.isStopping) && noteHold.current ? (
          // A held voice note: the bar covers the row, which stays mounted
          // underneath because the press lives on its mic.
          <View style={[StyleSheet.absoluteFill, { justifyContent: "flex-end", backgroundColor: "#0B0B0C" }]}>
            {noteHeld ? <View style={{ position: "absolute", left: 0, right: 0, bottom: "100%", paddingBottom: 8 }}><NoteHoldHint /></View> : null}
            <VoiceNoteRecordingOverlay recorder={recorder} />
          </View>
        ) : null}
      </View>
      </Animated.View>
      {giftOpen && myAddress ? (
        <GroupGiftSheet communityId={community.id} walletAddress={myAddress} post={postGift} onClose={() => setGiftOpen(false)} />
      ) : null}
      <VideoNoteOverlay rec={videoNote} />

      {gifOpen && (
        <GifPicker
          visible={gifOpen}
          onClose={() => {
            setGifOpen(false);
            keyboardSwap.restore();
          }}
          onPick={(url) => {
            setGifOpen(false);
            keyboardSwap.restore();
            setPendingMedia({ scope: mediaScope, type: "gif", url });
          }}
        />
      )}

      <WhenOpened open={translator.pickerOpen}>
        {() => (
          <LanguageSelectModal
            visible={translator.pickerOpen}
            onClose={translator.closePicker}
            onSelect={translator.choose}
            selected={translator.lang}
            title={t("common.translate")}
            subtitle=""
          />
        )}
      </WhenOpened>

      {/* Only moderators ever open this; until then its hooks stay out of every render. */}
      <WhenOpened open={!!memberActions}>
        {() => (
          <MemberActionsSheet
            community={community}
            membership={membership}
            target={memberActions}
            visible={!!memberActions}
            onClose={() => setMemberActions(null)}
            onEditRights={() => setMemberActions(null)}
            onViewProfile={(m) => setTimeout(() => showProfile(m.wallet_address), 250)}
          />
        )}
      </WhenOpened>

      {!!reactorsMessage && !!reactorsFor && (
        <ChatReactorsSheet
          reactions={reactorsMessage.reactions ?? {}}
          focusEmoji={reactorsFor.emoji}
          onClose={() => setReactorsFor(null)}
          onOpenProfile={(id) => {
            setReactorsFor(null);
            handleOpenProfile(id);
          }}
        />
      )}

      {active && (
        <MessageMenuHost key={community.id} menu={messageMenu}
          onVisibilityChange={Platform.OS === "android" ? onVisibilityChange : undefined}>
          {(held, close) => {
            if (!held) return null;
            const sheetFor = held.message;
            const sheetIsMine = !!myAddress && sheetFor.wallet_address?.toLowerCase() === myAddress;
            const sheetCanEdit = sheetIsMine && sheetFor.message_type === "text" && !!sheetFor.content;
            const sheetCanDelete = !!sheetFor.id;
            const saveGif = saveGifAction(sheetFor.message_type === "gif" ? sheetFor.image_url || sheetFor.content : null);
            const actions = (
              <>
                <ReplyTarget close={close} sender={personName(sheetFor)}
                  text={sheetFor.message_type === "gif" ? "GIF" : chatBodyText(sheetFor)} />
                {canSend && (
                  <View style={styles.emojiRow}>
                    {recentFirst(REACTION_EMOJIS, 6).map((emoji) => (
                      <Pressable
                        key={emoji}
                        style={styles.emojiBtn}
                        onPress={() => {
                          pushRecent(emoji);
                          handleToggleReaction(sheetFor.id, emoji);
                          close();
                        }}
                      >
                        <Text style={{ fontSize: 18 }}>{emoji}</Text>
                      </Pressable>
                    ))}
                    <Pressable
                      style={styles.emojiBtn}
                      accessibilityLabel={t("emojiPicker.moreReactions")}
                      onPress={() => {
                        const msg = sheetFor;
                        close();
                        if (Platform.OS === "android") setMoreFor(msg);
                        else {
                          if (moreTimer.current) clearTimeout(moreTimer.current);
                          moreTimer.current = setTimeout(() => setMoreFor(msg), 350);
                        }
                      }}
                    >
                      <Icon name="Plus" size={18} color="#A1A1AA" />
                    </Pressable>
                  </View>
                )}

                {isMember && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      setEditing(null);
                      setReplyTo(sheetFor);
                      close();
                    }}
                  >
                    <Icon name="Reply" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {t("communities.reply", { defaultValue: "Reply" })}
                    </Text>
                  </Pressable>
                )}

                <MoreActions key={sheetFor.id}>
                {/* Who reacted, from the hold menu too (not only by holding a pill). */}
                {Object.values(((sheetFor as { reactions?: Record<string, string[]> }).reactions) || {}).some((who) => who?.length > 0) && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      const msg = sheetFor;
                      const first = Object.entries(((msg as { reactions?: Record<string, string[]> }).reactions) || {})
                        .sort(([, a], [, b]) => (b?.length || 0) - (a?.length || 0))[0]?.[0] ?? "";
                      close();
                      const show = () => setReactorsFor({ id: msg.id, emoji: first });
                      if (Platform.OS === "android") show();
                      else setTimeout(show, 350);
                    }}
                    accessibilityRole="button"
                  >
                    <Icon name="SmilePlus" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {t("communities.chatPanel.reactions", { defaultValue: "Reactions" })}
                    </Text>
                  </Pressable>
                )}

                {!sheetIsMine && !groupGiftId(sheetFor) && canTranslateDm(chatBodyText(sheetFor)) && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      const id = sheetFor.id;
                      const text = chatBodyText(sheetFor);
                      const shown = getDmTranslation(id)?.status === "shown";
                      const at = sheetFor.created_at;
                      close();
                      if (shown) {
                        void toggleDmTranslation(id, text);
                        return;
                      }
                      // Translate also translates everything other people wrote above it.
                      void translateDmAndAbove(id, text, visibleMessages
                        .filter((m) => m.created_at <= at && (!myAddress || m.wallet_address?.toLowerCase() !== myAddress))
                        .map((m) => ({ id: m.id, content: chatBodyText(m), at: new Date(m.created_at).getTime() })));
                    }}
                  >
                    <Icon
                      name={getDmTranslation(sheetFor.id)?.status === "shown" ? "RotateCcw" : "Languages"}
                      size={16}
                      color="#FFFFFF"
                    />
                    <Text style={styles.sheetRowText}>
                      {getDmTranslation(sheetFor.id)?.status === "shown"
                        ? t("common.showOriginal", { defaultValue: "Show original" })
                        : t("common.translate", { defaultValue: "Translate" })}
                    </Text>
                  </Pressable>
                )}

                {!!sheetFor.content && !groupGiftId(sheetFor) && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      copyToClipboard(sheetFor.content);
                      close();
                      toastSuccess(
                        t("communities.chatPanel.copied", { defaultValue: "Message copied" }),
                      );
                    }}
                  >
                    <Icon name="Copy" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {t("communities.chatPanel.copyText", { defaultValue: "Copy text" })}
                    </Text>
                  </Pressable>
                )}

                {saveGif && (
                  <Pressable style={styles.sheetRow} onPress={() => { close(); saveGif.onPress(); }}>
                    <Icon name={saveGif.icon} size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>{saveGif.label}</Text>
                  </Pressable>
                )}

                {!!community.slug && canLinkMessage(sheetFor.id) && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      copyChatMessageLink({ kind: "community", slug: community.slug }, sheetFor.id);
                      close();
                    }}
                  >
                    <Icon name="Link" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>{copyLinkLabel()}</Text>
                  </Pressable>
                )}

                {!!myAddress && !(sheetFor as { send_state?: string }).send_state && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      const msg = sheetFor;
                      close();
                      markUnreadFrom(msg);
                    }}
                  >
                    <Icon name="Mail" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {t("msgMenu.markUnreadFromHere", { defaultValue: "Mark unread from here" })}
                    </Text>
                  </Pressable>
                )}

                {sheetCanEdit && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      setReplyTo.complete(replyTo, null);
                      setEditing(sheetFor);
                      close();
                    }}
                  >
                    <Icon name="Pencil" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {t("common.edit", { defaultValue: "Edit" })}
                    </Text>
                  </Pressable>
                )}

                {sheetIsMine && onBubbleColor && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      close();
                      // iOS will not open a sheet while the menu is still closing.
                      if (Platform.OS === "android") onBubbleColor();
                      else setTimeout(onBubbleColor, 350);
                    }}
                  >
                    <Icon name="Palette" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>{t("chatBubble.title")}</Text>
                  </Pressable>
                )}

                {canPin && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      const next = !sheetFor.pinned_at;
                      void setPinned(sheetFor.id, next);
                      close();
                    }}
                  >
                    <Icon name="Pin" size={16} color="#FFFFFF" />
                    <Text style={styles.sheetRowText}>
                      {sheetFor.pinned_at
                        ? t("communities.unpin", { defaultValue: "Unpin" })
                        : t("communities.pin", { defaultValue: "Pin" })}
                    </Text>
                  </Pressable>
                )}

                {sheetCanDelete && (
                  <Pressable style={styles.sheetRow} onPress={() => { close(); confirmDelete(sheetFor); }}>
                    <Icon name="Trash2" size={16} color="#F4F4F5" />
                    <Text style={[styles.sheetRowText, { color: "#F4F4F5" }]}>
                      {t("common.delete", { defaultValue: "Delete" })}
                    </Text>
                  </Pressable>
                )}

                {/* Anyone can report someone else's message (App Review 1.2). */}
                {!sheetIsMine && !!sheetFor.wallet_address && (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      const msg = sheetFor;
                      close();
                      openMessageReport({
                        userId: msg.wallet_address,
                        userName: msg.display_name || msg.username || undefined,
                        where: `Community chat ${community?.slug ?? ""}`.trim(),
                        messageId: String(msg.id),
                        text: chatBodyText(msg),
                      });
                    }}
                  >
                    <Icon name="Flag" size={16} color="#F4F4F5" />
                    <Text style={[styles.sheetRowText, { color: "#F4F4F5" }]}>
                      {t("postOptions.report", { defaultValue: "Report" })}
                    </Text>
                  </Pressable>
                )}

                <Pressable style={styles.sheetCancel} onPress={close}>
                  <Text style={styles.sheetCancelText}>
                    {t("common.cancel", { defaultValue: "Cancel" })}
                  </Text>
                </Pressable>
                </MoreActions>
              </>
            );
            return (
              <MessageActionLayer replyDrawer keyboardInset={held.inset ?? 0} bottomInset={held.inset ? 0 : insets.bottom + 8} onClose={close}>
                <View style={{ padding: 16 }}>{actions}</View>
              </MessageActionLayer>
            );
          }}
        </MessageMenuHost>
      )}
      <WhenOpened open={!!deleteReq}>
        {() => (
          <DeleteMessageSheet request={deleteReq} onClose={() => setDeleteReq(null)} />
        )}
      </WhenOpened>

      <WhenOpened open={!!moreFor}>
        {() => (
          <EmojiSheet
            visible={!!moreFor}
            onClose={() => setMoreFor(null)}
            selected={
              moreFor && myAddress
                ? Object.entries(moreFor.reactions ?? {})
                    .filter(([, addresses]) => addresses?.some((a) => a.toLowerCase() === myAddress))
                    .map(([emoji]) => emoji)
                : undefined
            }
            onSelect={(emoji) => {
              if (moreFor) handleToggleReaction(moreFor.id, emoji);
            }}
          />
        )}
      </WhenOpened>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  clip: { flex: 1, overflow: "hidden" },
  joinLine: { alignSelf: "center", color: "#A1A1AA", fontSize: 12, paddingVertical: 6, paddingHorizontal: 16 },

  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  listEmpty: { flex: 1 },
  listContent: { paddingVertical: 6 },
  landing: { opacity: 0 },
  dim: { color: "#A1A1AA", fontSize: 12, textAlign: "center" },

  flash: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },

  messageImage: {
    width: 180,
    maxWidth: "100%",
    height: 180,
    borderRadius: 10,
    marginBottom: 4,
    backgroundColor: "rgba(255,255,255,0.04)",
  },

  reactionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  // A bright ring, not just a fill: the theme repaints pill fills, so a fill
  // alone never told your own reaction apart.
  reactionPillMine: {
    borderWidth: 1.5,
    borderColor: "#F9FBFF",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  reactionCount: { color: "#A1A1AA", fontSize: 10 },


  showMore: { alignSelf: "center", paddingVertical: 8, paddingHorizontal: 14 },
  jumpWrap: {
    position: "absolute",
    right: 12,
    bottom: 10,
  },
  showMoreText: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },

  contextBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  contextName: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  contextBody: { color: "#A1A1AA", fontSize: 12 },

  slowModeLine: {
    color: "#808089",
    fontSize: 11,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingTop: 4,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  // Public Chat's metrics (components/LiveChat/LiveChatInput.tsx): a 52pt
  // box for the words with no frame, then 38pt buttons spread over one row.
  input: {
    minHeight: 52,
    maxHeight: 128,
    marginHorizontal: 12,
    marginTop: 8,
    padding: 0,
    paddingTop: 4,
    color: "#FFFFFF",
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
    textAlignVertical: "top",
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingTop: 4,
  },
  mediaBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  moreMedia: { marginLeft: 10, fontSize: 14, fontWeight: "600", color: "#E4E4E7" },
  cooldownText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },

  noticeRow: {
    flex: 1,
    marginHorizontal: 12,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  noticeText: { color: "#A1A1AA", fontSize: 12, flexShrink: 1, textAlign: "center" },
  noticePending: { backgroundColor: "transparent", borderColor: "transparent" },

  emojiRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  emojiBtn: {
    flexShrink: 1,
    width: 40,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  sheetRowText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  sheetCancel: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  sheetCancelText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
});
