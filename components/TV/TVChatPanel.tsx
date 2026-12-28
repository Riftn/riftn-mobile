import ReplyTarget from "../Chat/ReplyTarget";
import LoadErrorState from "../ui/LoadErrorState";
import { useSceneText } from "../../theme/sceneText";
import { MessageMenuHost, useMenuAutoFollow, useMessageMenu } from "../Chat/MessageMenuHost";
import { measureMessageRow, type MessageLayout } from "../Chat/measureMessageRow";
import MessageActionLayer from "../Chat/MessageActionLayer";
import { formatClockTime } from "../../libs/date.util";
import { useDraftState } from "../../hooks/useDraftState";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * TVChatPanel
 * ===========
 * Live chat under a playing TV channel. One room per channel.
 *
 * The message row is the LiveChatMessage row: same display-name fallback chain,
 * same staking badge from resolveBadgeBalance/getBadgeUrl, same `h:mm AM/PM`
 * timestamp, same quoted-reply block, same reaction pills — so a message reads
 * the same here as it does in the main live chat.
 *
 * Sizing is the caller's job: this fills whatever box it is given (flex: 1).
 *
 * Also the live chat inside a Stage room (pass `room`): same row, same
 * composer, on the stage_chat_messages table web's StageChat uses.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  Platform,
  ActivityIndicator,
  StyleSheet,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { getAvatarUrl, getBadgeUrl, resolveBadgeBalance } from "../../libs/misc";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { useRoomChat, type ChatRoom, type TvChatMessage } from "../../hooks/useTvChat";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import EmojiSheet from "../Upload/EmojiSheet";
import LiveChatEmojiButton from "../LiveChat/LiveChatEmojiButton";
import WhenOpened from "../ui/WhenOpened";
import LanguageSelectModal from "../Settings/LanguageSelectModal";
import { useComposeTranslate } from "../../hooks/useComposeTranslate";
import { InlineEmoji, expandEmojiTokens } from "../common/EmojiText";
import { ReactionArrivalScope, ReactionGlyph, RollingCount, useReactionHost } from "../ChatReactions/ReactionArrival";
import { useTranslation as useTextTranslation } from "../../hooks/useTranslation";
import TranslateButton from "../ui/TranslateButton";
import { MessageReportModal, type MessageReport } from "../common/MessageReportHost";
import { stripBold } from "../../libs/bold-markup";
import { personName } from "../../libs/person-name";
import NameBadge from "../common/NameBadge";
import { ChatLinesSkeleton } from "../LiveChat/ChatLinesSkeleton";
import { wallRows } from "../common/RowWall";
import EmptyArt from "../ui/EmptyArt";

const REACTION_EMOJIS = ["🔥", "❤️", "😂", "👀", "💯", "🙌"];
const MAX_LEN = 500;

const formatTime = (iso: string): string => formatClockTime(new Date(iso));

const messageKey = (m: TvChatMessage) => m.id;
const LIST_STYLE = { flex: 1, minHeight: 0 } as const;
const LIST_EMPTY_CONTENT = { flex: 1 } as const;
const LIST_CONTENT = { paddingVertical: 6 } as const;

// Memoised: a row only changes with its own message, so the list can skip the
// rest when one arrives or the row order shifts.
type HeldLine = { message: TvChatMessage; layout: MessageLayout };

type ChatRowProps = {
  message: TvChatMessage;
  myAddress: string;
  onReply: (m: TvChatMessage) => void;
  onDelete: (id: string) => void;
  /** Stage host: may delete anyone's message in their room. */
  canModerate?: boolean;
  onToggleReaction: (id: string, emoji: string) => void;
  onMoreReactions: (m: TvChatMessage) => void;
  onOpenProfile: (identifier: string) => void;
  onHold: (line: HeldLine) => void;
  /** Signed-in viewers only; never offered on your own message. */
  onReport?: (m: TvChatMessage) => void;
};

const ChatRow = React.memo<ChatRowProps>(({ message, myAddress, onToggleReaction, onOpenProfile, onHold }) => {
  const { t } = useTranslation();
  const row = useRef<View>(null);
  const hold = () => {
    measureMessageRow(row, layout => onHold({ message, layout }));
  };
  const translation = useTextTranslation({ content: message.content || "" }, null, "chat", true, message.id);

  const isMe = message.wallet_address?.toLowerCase() === myAddress;
  const displayName =
    personName(message, t("tv.anon"));
  const avatarUrl = getAvatarUrl(message.avatar_url || "");
  const badgeImg = getBadgeUrl(resolveBadgeBalance({ badgeBalance: message.badge_balance }), { username: message.username });

  const reactionEntries = useMemo(
    () => Object.entries(message.reactions || {}).filter(([, addrs]) => addrs.length > 0),
    [message.reactions]
  );
  useReactionHost(message.id);

  const profileId = message.username || message.wallet_address;

  return (
    <Pressable
      ref={row}
      collapsable={false}
      onLongPress={hold}
      className="flex-row px-3 py-1.5"
    >
      <Pressable onPress={() => profileId && onOpenProfile(profileId)}>
        <Avatar uri={avatarUrl} size={32} name={displayName} />
      </Pressable>

      <View className="flex-1 ml-2.5">
        <View className="flex-row items-baseline gap-1.5 mb-0.5 flex-wrap">
          <Text
            className={`font-bold text-[13px] ${isMe ? "text-theme-accent" : "text-white"}`}
            numberOfLines={1}
            onPress={() => profileId && onOpenProfile(profileId)}
          >
            {displayName}
          </Text>
          <NameBadge address={message.wallet_address} badge={badgeImg} size={13} lineHeight={20} rowGap={6} />
          <Text className="text-white/60 text-xs ml-auto">
            {formatTime(message.created_at)}
          </Text>
        </View>

        {!!message.reply_to && (
          <View className="bg-white/5 rounded-lg px-2.5 py-1.5 mb-1">
            <Text className="text-white/70 text-xs font-medium" numberOfLines={1}>
              {message.reply_to.sender_name}
            </Text>
            <Text className="text-white/50 text-xs" numberOfLines={1}>
              {stripBold(message.reply_to.content)}
            </Text>
          </View>
        )}

        {!!message.content && (
          <View>
            <Text className="text-white/70 text-[13px] leading-5">{expandEmojiTokens(translation.isTranslated ? translation.translatedTexts.content || message.content : message.content, { fontSize: 13 })}</Text>
            {translation.shouldShow && (
              <TranslateButton
                isTranslated={translation.isTranslated}
                isLoading={translation.isLoading}
                detectedLanguage={translation.sourceLang}
                onTranslate={translation.handleTranslate}
                onShowOriginal={translation.handleShowOriginal}
              />
            )}
          </View>
        )}

        {reactionEntries.length > 0 && (
          <View className="flex-row flex-wrap gap-1 mt-1">
            {reactionEntries.map(([emoji, addrs]) => {
              const mine = addrs.some((a) => a.toLowerCase() === myAddress);
              return (
                <Pressable
                  key={emoji}
                  onPress={() => onToggleReaction(message.id, emoji)}
                  style={[styles.reactionPill, mine && styles.reactionPillMine]}
                  hitSlop={8}
                >
                  <ReactionGlyph messageId={message.id} emoji={emoji} addresses={addrs} me={myAddress} size={11} still={<InlineEmoji value={emoji} size={11} />} />
                  <RollingCount value={addrs.length} style={[styles.reactionCount, mine && { color: "#FFFFFF" }]} />
                </Pressable>
              );
            })}
          </View>
        )}

      </View>
    </Pressable>
  );
});
ChatRow.displayName = "ChatRow";

function ChatPicker({ message, myAddress, onReply, onDelete, canModerate, onToggleReaction, onMoreReactions, onReport, close }:
  Omit<ChatRowProps, "onHold" | "onOpenProfile"> & { close: () => void }) {
  const { t } = useTranslation();
  const isMe = message.wallet_address?.toLowerCase() === myAddress;
  return (
    <View style={styles.anchoredPicker}>
      {REACTION_EMOJIS.map((emoji) => (
        <Pressable
          key={emoji}
          accessibilityRole="button"
          accessibilityLabel={emoji}
          onPress={() => {
            onToggleReaction(message.id, emoji);
            close();
          }}
          style={styles.pickerBtn}
          hitSlop={4}
        >
          <Text style={{ fontSize: 15 }}>{emoji}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => {
          close();
          onMoreReactions(message);
        }}
        style={styles.pickerBtn}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={t("emojiPicker.moreReactions")}
      >
        <Icon name="Plus" size={14} color="#A1A1AA" />
      </Pressable>
      <Pressable
        onPress={() => {
          onReply(message);
          close();
        }}
        style={styles.pickerBtn}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={t("tv.reply")}
      >
        <Icon name="Reply" size={14} color="#A1A1AA" />
      </Pressable>
      {(isMe || canModerate) && (
        <Pressable
          onPress={() => {
            onDelete(message.id);
            close();
          }}
          style={styles.pickerBtn}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t("common.delete")}
        >
          <Icon name="Trash2" size={14} color="#F4F4F5" />
        </Pressable>
      )}
      {/* Anyone can report someone else's message (App Review 1.2). */}
      {!isMe && !!onReport && !!message.wallet_address && (
        <Pressable
          onPress={() => {
            close();
            onReport(message);
          }}
          style={styles.pickerBtn}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t("dm.reportMessage")}
        >
          <Icon name="Flag" size={14} color="#F4F4F5" />
        </Pressable>
      )}
    </View>
  );
}

interface TVChatPanelProps {
  channelId: string;
  /** Subscribe only while the player is open. */
  enabled?: boolean;
  /** Extra bottom padding for the safe-area inset when the keyboard is closed. */
  bottomInset?: number;
  /**
   * Closes the player this panel lives in. The profile sheet is a native
   * Modal presented from the app root, and on iOS UIKit refuses that while the
   * player Modal is up, so a profile tap closes the player first and opens the
   * sheet once the dismissal has finished.
   */
  onClosePlayer?: () => void;
  /** Another room than a TV channel (a stage). Defaults to channelId's TV room. */
  room?: ChatRoom;
  /** Clear root so the room behind (stage cover art) shows through. */
  transparent?: boolean;
  /** Labels for a room that isn't live chat (a recording's comments). */
  labels?: { title?: string; placeholder?: string; empty?: string; signIn?: string };
  /** Adds the public chat's emoji button to the composer. */
  showEmojiPicker?: boolean;
  /** Called with the room's messages whenever they change (a stage feeds its crowd energy). */
  onMessages?: (messages: TvChatMessage[]) => void;
}

const TVChatPanel: React.FC<TVChatPanelProps> = ({
  channelId,
  enabled = true,
  bottomInset = 0,
  onClosePlayer,
  room,
  transparent = false,
  labels,
  showEmojiPicker = false,
  onMessages,
}) => {
  const { t } = useTranslation();
  const onScene = useSceneText();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const { showUserProfile } = useUserProfileSheet();
  const listRef = useRef<FlatList<TvChatMessage>>(null);
  const atBottomRef = useRef(true);
  const menu = useMessageMenu<HeldLine>();

  const [text, setText] = useSurfaceDraft("components/TV/TVChatPanel.tsx:text", "", channelId);
  const inputRef = useRef<TextInput>(null);
  const [replyTo, setReplyTo] = useDraftState<TvChatMessage | null>(`tv:${channelId}:reply`, null);
  const [sending, setSending] = useState(false);
  const translator = useComposeTranslate(text, (value) => setText(value.slice(0, MAX_LEN)), undefined, "chat");
  // Message whose full emoji picker is open.
  const [moreFor, setMoreFor] = useState<TvChatMessage | null>(null);
  // Message being reported. The sheet mounts inside this panel rather than at
  // the app root: in a stage the panel is inside the room's own Modal, and iOS
  // will not present the root's sheet over it.
  const [reportFor, setReportFor] = useState<MessageReport | null>(null);

  const myAddress = (user?.walletAddress || user?.address || "").toLowerCase();
  const isSignedIn = !!myAddress;

  const { messages, isLoading, failed, refetch, isHost, sendMessage, deleteMessage, addReaction, removeReaction } =
    useRoomChat(room ?? { table: "tv_chat_messages", column: "channel_id", id: channelId }, enabled);

  useEffect(() => {
    onMessages?.(messages);
  }, [messages, onMessages]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const handleSend = useCallback(() => {
    const body = text.trim();
    if (!body || sending) return;
    requireAuth(async () => {
      setSending(true);
      try {
        await sendMessage(body, replyTo?.id);
        setText.complete(text, "");
        setReplyTo.complete(replyTo, null);
        atBottomRef.current = true;
        scrollToBottom();
      } catch {
        // toast already raised in the hook
      } finally {
        setSending(false);
      }
    });
  }, [text, sending, requireAuth, sendMessage, replyTo, scrollToBottom, setText, setReplyTo]);

  // Read through a ref: these three change with every message that arrives,
  // and a new handler each time would re-render every row in the list.
  const reactionRef = useRef({ messages, addReaction, removeReaction });
  reactionRef.current = { messages, addReaction, removeReaction };
  const handleToggleReaction = useCallback(
    (id: string, emoji: string) => {
      requireAuth(() => {
        const now = reactionRef.current;
        const msg = now.messages.find((m) => m.id === id);
        const mine = msg?.reactions?.[emoji]?.some((a) => a.toLowerCase() === myAddress);
        if (mine) void now.removeReaction(id, emoji);
        else void now.addReaction(id, emoji);
      });
    },
    [requireAuth, myAddress]
  );

  const handleDelete = useCallback((id: string) => void deleteMessage(id), [deleteMessage]);

  const handleOpenProfile = useCallback(
    (identifier: string) => {
      if (Platform.OS === "ios" && onClosePlayer) {
        onClosePlayer();
        setTimeout(() => showUserProfile(identifier, { source: "tv-chat" }), 300);
        return;
      }
      showUserProfile(identifier, { source: "tv-chat" });
    },
    [showUserProfile, onClosePlayer]
  );

  const reportWhere = room?.table === "stage_chat_messages"
    ? `${labels ? "Stage recording comments" : "Stage chat"} ${room.id}`
    : `TV chat ${channelId}`;
  const handleReport = useCallback(
    (m: TvChatMessage) =>
      setReportFor({
        userId: m.wallet_address,
        userName: m.display_name || m.username || undefined,
        where: reportWhere,
        messageId: m.id,
        text: m.content,
      }),
    [reportWhere]
  );

  const renderItem = useCallback(
    ({ item }: { item: TvChatMessage }) => (
      <ChatRow
        message={item}
        myAddress={myAddress}
        onReply={setReplyTo}
        onDelete={handleDelete}
        canModerate={isHost}
        onToggleReaction={handleToggleReaction}
        onMoreReactions={setMoreFor}
        onOpenProfile={handleOpenProfile}
        onHold={menu.open}
        onReport={isSignedIn ? handleReport : undefined}
      />
    ),
    [menu, myAddress, handleDelete, isHost, handleToggleReaction, handleOpenProfile, setReplyTo, isSignedIn, handleReport]
  );

  // Stable list props, so typing in the composer does not re-render the list.
  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    atBottomRef.current =
      contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
  }, []);
  const autoFollow = useMenuAutoFollow(listRef, atBottomRef);
  const emptyLabel = labels?.empty ?? t("tv.noMessages");
  const listEmpty = useMemo(
    () => failed ? <LoadErrorState compact onRetry={refetch} /> : (
      <View style={styles.center}>
        <EmptyArt icon="messages" />
        <Text style={[styles.dim, transparent && onScene]}>{emptyLabel}</Text>
      </View>
    ),
    [emptyLabel, transparent, onScene, failed, refetch]
  );

  // Same props between renders, so an open picker sits out the panel's
  // re-renders (every message that arrives behind it).
  const closeMore = useCallback(() => setMoreFor(null), []);
  const moreSelected = useMemo(
    () =>
      moreFor && myAddress
        ? Object.entries(moreFor.reactions ?? {})
            .filter(([, addresses]) => addresses?.some((a) => a.toLowerCase() === myAddress))
            .map(([emoji]) => emoji)
        : undefined,
    [moreFor, myAddress]
  );
  const handleMoreSelect = useCallback(
    (emoji: string) => {
      if (moreFor) handleToggleReaction(moreFor.id, emoji);
    },
    [moreFor, handleToggleReaction]
  );

  return (
    <View style={[styles.root, transparent && { backgroundColor: "transparent" }]}>
      <View style={styles.header}>
        <Icon name="MessageEnvelope" size={13} color="#A1A1AA" />
        <Text style={[styles.headerText, transparent && onScene]}>{labels?.title ?? t("tv.liveChat")}</Text>
      </View>

      {isLoading ? (
        <View style={styles.waiting}><ChatLinesSkeleton /></View>
      ) : (
        <ReactionArrivalScope style={{ flex: 1, minHeight: 0 }}>
        <FlatList
          style={LIST_STYLE}
          ref={listRef}
          data={messages}
          keyExtractor={messageKey}
          renderItem={wallRows(renderItem, "tv-chat")}
          contentContainerStyle={
            messages.length === 0 ? LIST_EMPTY_CONTENT : LIST_CONTENT
          }
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          initialNumToRender={20}
          maxToRenderPerBatch={20}
          onScroll={handleScroll}
          onScrollBeginDrag={menu.close}
          scrollEventThrottle={100}
          onContentSizeChange={autoFollow.follow}
          ListEmptyComponent={listEmpty}
        />
        </ReactionArrivalScope>
      )}

      {!!replyTo && (
        <View style={styles.replyBar}>
          <Icon name="Reply" size={13} color="#FFFFFF" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.replyName} numberOfLines={1}>
              {replyTo.display_name || replyTo.username || t("tv.user")}
            </Text>
            <Text style={styles.replyBody} numberOfLines={1}>
              {stripBold(replyTo.content) || t("tv.media")}
            </Text>
          </View>
          <Pressable
            onPress={() => setReplyTo.complete(replyTo, null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("tv.dismissReply")}
          >
            <Icon name="X" size={14} color="#A1A1AA" />
          </Pressable>
        </View>
      )}

      <View style={[styles.composer, { paddingBottom: 8 + bottomInset }]}>
        {isSignedIn ? (
          <>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={(v) => v.length <= MAX_LEN && setText(v)}
              placeholder={labels?.placeholder ?? t("tv.typeHere")}
              placeholderTextColor="#8B8D90"
              style={styles.input}
              multiline
              maxLength={MAX_LEN}
            />
            {showEmojiPicker && (
              <View style={styles.emojiSlot}>
                <LiveChatEmojiButton
                  style={styles.emojiKey}
                  inputRef={inputRef}
                  onSelect={(emoji) => setText((prev) => (prev + emoji).slice(0, MAX_LEN))}
                />
              </View>
            )}
            {/* Tap: into the picked language. Hold: pick another. */}
            {!!room && (
              <Pressable
                onPress={() => void translator.translate()}
                onLongPress={translator.openPicker}
                disabled={translator.busy}
                style={styles.emojiSlot}
                accessibilityRole="button"
                accessibilityLabel={t("common.translate")}
              >
                {translator.busy
                  ? <ActivityIndicator size="small" color="#FFFFFF" />
                  : <Icon name="Languages" size={20} color={text.trim() ? "#FFFFFF" : "#8B8D90"} />}
              </Pressable>
            )}
            <Pressable
              onPress={handleSend}
              disabled={!text.trim() || sending}
              style={[styles.sendBtn, (!text.trim() || sending) && { opacity: 0.4 }]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t("tv.send")}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Icon name="Send" size={18} color="#FFFFFF" />
              )}
            </Pressable>
          </>
        ) : (
          <Pressable onPress={() => requireAuth(() => {})} style={styles.signInBtn}>
            <Icon name="LogIn" size={14} color="#A1A1AA" />
            <Text style={styles.signInText}>{labels?.signIn ?? t("tv.signInToChat")}</Text>
          </Pressable>
        )}
      </View>

      {enabled && (
        <MessageMenuHost key={room?.id ?? channelId} menu={menu} onVisibilityChange={autoFollow.onVisibilityChange}>
          {(held, close) => held && (
            <MessageActionLayer replyDrawer keyboardInset="auto" onClose={close}>
              <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
                <ReplyTarget close={close} sender={personName(held.message)} text={held.message.content} />
              </View>
              <ChatPicker message={held.message} myAddress={myAddress} onReply={setReplyTo} onDelete={handleDelete}
                canModerate={isHost} onToggleReaction={handleToggleReaction} onMoreReactions={setMoreFor}
                onReport={isSignedIn ? handleReport : undefined} close={close} />
            </MessageActionLayer>
          )}
        </MessageMenuHost>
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
      <WhenOpened open={!!moreFor}>
        {() => (
          <EmojiSheet
            visible={!!moreFor}
            onClose={closeMore}
            selected={moreSelected}
            onSelect={handleMoreSelect}
          />
        )}
      </WhenOpened>
      <MessageReportModal report={reportFor} onClose={() => setReportFor(null)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  headerText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },

  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  waiting: { flex: 1, minHeight: 0 },
  dim: { color: "#A1A1AA", fontSize: 12, textAlign: "center" },

  reactionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#3F3F46",
    backgroundColor: "rgba(39,39,42,0.5)",
  },
  reactionPillMine: {
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  reactionCount: { color: "#A1A1AA", fontSize: 12 },

  anchoredPicker: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", padding: 8,
  },
  pickerRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 2,
    marginTop: 6,
    padding: 3,
    borderRadius: 10,
    backgroundColor: "#27272A",
    alignSelf: "flex-start",
  },
  pickerBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },

  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(39,39,42,0.7)",
  },
  replyName: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  replyBody: { color: "#A1A1AA", fontSize: 12 },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  // One line tall at rest and the same height as the keys beside it.
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 96,
    color: "#FFFFFF",
    fontSize: 14,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 11,
    textAlignVertical: "center",
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  emojiSlot: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  emojiKey: { width: 44, height: 44 },
  sendBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  signInBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  signInText: { color: "#A1A1AA", fontSize: 14, fontWeight: "600" },
});

export default TVChatPanel;
