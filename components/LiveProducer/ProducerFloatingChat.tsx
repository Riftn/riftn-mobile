import { measureMessageRow } from "../Chat/measureMessageRow";
import { formatCount } from '../../libs/format-count';
import { translateCopy as _translateCopy } from "../../i18n/copy";
import { useMentions } from "../../hooks/useMentions";
import { createChatRestorer } from "../../libs/chat-restore";
import MentionSuggestions from "../common/MentionSuggestions";
import { useDraftState } from '../../hooks/useDraftState';
import { DhbCoin } from "../common/DhbCoin";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  Pressable,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import ArrowUpCircle from "lucide-react-native/dist/esm/icons/circle-arrow-up";
import MessageCircle from "lucide-react-native/dist/esm/icons/message-circle";
import MessageCircleOff from "lucide-react-native/dist/esm/icons/message-circle-off";
import { StreamActivityType } from "../../services/enums/livestream.enum";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import Avatar from "../common/Avatar";
import { getAvatarUrl } from "../../libs/misc";
import { useComposerKeyboard } from "../../hooks/useComposerKeyboard";
import { colorForUser, type UserReference, type ChatHoldLayout } from "../LiveViewer/LiveViewerChat";
import { ReactionArrivalScope, ReactionGlyph, RollingCount, useReactionHost } from "../ChatReactions/ReactionArrival";
import { PointsIcon } from "../LiveViewer/PointsIcon";
import LiveChatEmojiButton from "../LiveChat/LiveChatEmojiButton";
import { usePersonName } from "../../hooks/usePersonName";
import { useHoldChatPlace } from "../../hooks/useHoldChatPlace";
import { producerChatHeight } from "../LiveViewer/LiveWatchPanel";
import { chatListWindow } from "../../libs/chatListWindow";
import { wallRows } from "../common/RowWall";

const CHAT_MAX_LENGTH = 240;

export interface ProducerChatActivity {
  status: StreamActivityType | "SYSTEM";
  address?: string;
  createdAt?: number;
  /** Full user reference from socket `user` / REST `account` field. */
  user?: UserReference;
  meta?: Record<string, any> & {
    username?: string;
    content?: string;
    amount?: number;
    avatarImageUrl?: string;
    message?: string;
  };
  optimistic?: boolean;
  /** The chat line's id, once the room has it. */
  id?: string;
  /** emoji -> who reacted. */
  reactions?: Record<string, string[]>;
}

interface ProducerFloatingChatProps {
  activities: ProducerChatActivity[];
  isLive: boolean;
  chatEnabled: boolean;
  canSend: boolean;
  draftScope: string | null;
  onSendMessage: (content: string) => Promise<boolean>;
  onToggleChatEnabled?: () => void;
  settingsUpdating?: boolean;
  /** Hold a line: reactions, who reacted, Copy, Moderate, Delete. */
  onHold?: (activity: ProducerChatActivity, layout: ChatHoldLayout | null) => void;
  /** Tap a reaction: who left it. */
  onShowReactors?: (messageId: string) => void;
  /** The creator's wallet, lower case: their own reaction lands bigger. */
  me?: string;
  /** Keys drawn on the chat box's row, to its right (the live tools). */
  trailing?: React.ReactNode;
}

/** Display name from user ref or meta fallback; looked up by address when neither has one. */
const useActivityName = (a: ProducerChatActivity): string =>
  usePersonName(a.user?.address || a.address, { displayName: a.user?.displayName, username: a.user?.username || a.meta?.username }, _translateCopy("copy.04f8996da763", { defaultValue: "user" }));

/** Resolve the avatar from user ref or meta fallback, re-based onto the CDN. */
const resolveAvatarUrl = (a: ProducerChatActivity): string =>
  getAvatarUrl(a.user?.avatarImageUrl || a.meta?.avatarImageUrl);

/** Resolve identifier for profile sheet (prefer username, fallback address). */
const resolveProfileId = (a: ProducerChatActivity): string | undefined =>
  a.user?.username || a.user?.address || a.meta?.username || a.address;

/**
 * Messages sit straight on the broadcast now — no bubble behind them — so
 * every line carries its own shadow. Without it a white name over a bright
 * frame is unreadable, and the fix cannot be a slab: the slab is the thing
 * being removed.
 */
const onVideo = {
  textShadowColor: "rgba(0,0,0,0.85)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 3,
} as const;

/** Visible message types (filter join/leave noise) */
const VISIBLE_TYPES = new Set<string>([
  StreamActivityType.MESSAGE,
  StreamActivityType.REACTION,
  StreamActivityType.TIP,
  StreamActivityType.START,
  StreamActivityType.END,
]);

const hasOwn = Object.prototype.hasOwnProperty;

const shallowSame = (a: Record<string, any> | undefined, b: Record<string, any> | undefined): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) {
    if (!hasOwn.call(b, k) || a[k] !== b[k]) return false;
  }
  return true;
};

/**
 * Same line, field for field. The screen rebuilds every room line as a new
 * object each time a message arrives, so comparing by reference would redraw
 * the whole list for one new line.
 */
const sameActivity = (a: ProducerChatActivity, b: ProducerChatActivity): boolean => {
  if (a === b) return true;
  const x = a as Record<string, any>;
  const y = b as Record<string, any>;
  const keys = Object.keys(x);
  if (keys.length !== Object.keys(y).length) return false;
  for (const k of keys) {
    if (!hasOwn.call(y, k)) return false;
    if (x[k] === y[k]) continue;
    if ((k === "user" || k === "meta") && shallowSame(x[k], y[k])) continue;
    return false;
  }
  return true;
};

/** What makes a line itself, without its place in the list. */
const activityKey = (a: ProducerChatActivity): string => {
  const t = a.createdAt || 0;
  const who = (a.address || a.meta?.username || "").toLowerCase();
  const contentKey =
    a.meta?.content
      ? String(a.meta.content).slice(0, 16)
      : String(a.meta?.amount || "");
  return `${t}:${a.status}:${who}:${contentKey}`;
};

const ProducerFloatingChat: React.FC<ProducerFloatingChatProps> = ({
  activities,
  isLive,
  chatEnabled,
  canSend,
  draftScope,
  onSendMessage,
  onToggleChatEnabled,
  settingsUpdating,
  onHold,
  onShowReactors,
  me,
  trailing,
}) => {
  const { t } = useTranslation();
  const [message, setMessage] = useDraftState(draftScope, "");
  // @tagging: typing @ offers people, picking one fills in "@username ".
  const mentions = useMentions(message, setMessage as (t: string) => void, undefined, false);
  // Held only until the box has emptied, so a double tap is one line.
  const handedOver = useRef(false);
  useEffect(() => { handedOver.current = false; }, [message]);
  const restore = useRef(createChatRestorer()).current;
  const inputRef = useRef<TextInput>(null);
  const listRef = useRef<FlatList<ProducerChatActivity> | null>(null);
  const holdPlace = useHoldChatPlace();
  const { showUserProfile } = useUserProfileSheet();
  // Measured against the keys, like every other composer. Lifting by the raw
  // keyboard height ignored where the box sat and, on iPhone, ran alongside
  // the screen's own keyboard pan, which left the box under the keys.
  const composerKeyboard = useComposerKeyboard(0);
  const { height: windowHeight } = useWindowDimensions();
  const listMaxHeight = producerChatHeight(windowHeight);

  const handleUserPress = useCallback(
    (identifier: string) => {
      showUserProfile(identifier, { initialHeightPct: 0.4, source: "producer-chat" } as any);
    },
    [showUserProfile]
  );

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => VISIBLE_TYPES.has(a.status as string) || (a.status === "SYSTEM" && (a.meta?.kind === "follow" || a.meta?.kind === "reward" || a.meta?.kind === "pointsGift")));
  }, [activities]);

  const dataReversed = useMemo(
    () => filteredActivities.slice().reverse(),
    [filteredActivities]
  );

  // A key per line that does not move when a newer line arrives. The index in
  // the inverted list used to be part of the key, so every new message gave
  // every row a new key and the whole list was torn down and rebuilt. Lines
  // that would share a key are numbered from the oldest, which stays put.
  const keyByActivity = useMemo(() => {
    const keys = new Map<ProducerChatActivity, string>();
    const seen = new Map<string, number>();
    for (const a of filteredActivities) {
      const base = activityKey(a);
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      keys.set(a, `${base}:${n}`);
    }
    return keys;
  }, [filteredActivities]);

  const handleSend = useCallback(async () => {
    const content = message.trim();
    if (handedOver.current || !content || !canSend) return;
    handedOver.current = true;
    // The box empties as the line goes out, like the viewer's. Left until the
    // server answered, the sent words sat there and Send did nothing.
    const sent = message;
    setMessage("");
    mentions.reset();
    const delivered = await onSendMessage(content).catch(() => false);
    if (!delivered) setMessage((current) => restore(current, sent));
  }, [message, canSend, onSendMessage, setMessage, mentions, restore]);

  const renderItem = useCallback(
    ({ item }: { item: ProducerChatActivity }) => (
      <ChatBubble item={item} onUserPress={handleUserPress} onHold={onHold} onShowReactors={onShowReactors} me={me} />
    ),
    [handleUserPress, onHold, onShowReactors, me]
  );

  const keyExtractor = useCallback(
    (a: ProducerChatActivity, idx: number) => keyByActivity.get(a) ?? `${activityKey(a)}:i${idx}`,
    [keyByActivity]
  );

  return (
    <View className="px-3" pointerEvents="box-none" style={{ flexShrink: 1, minHeight: 0 }}>
      {isLive && onToggleChatEnabled ? (
        <View className="flex-row items-center mb-2" pointerEvents="box-none">
          <TouchableOpacity
            onPress={onToggleChatEnabled}
            activeOpacity={0.8}
            disabled={settingsUpdating}
            className={`flex-row items-center px-2.5 py-1 rounded-lg ${
              chatEnabled ? "bg-zinc-900/60" : "bg-white/20"
            }`}
          >
            {/* The icon says what the chat IS: open bubble when on, crossed
                out only when it's off. */}
            {chatEnabled ? (
              <MessageCircle color="#fff" size={12} />
            ) : (
              <MessageCircleOff color="rgba(255,255,255,0.5)" size={12} />
            )}
            <Text className="text-white/70 text-[10px] ml-1 font-medium">
              {chatEnabled ? t("live.chatOn") : t("live.chatOff")}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* The list dissolves at its top edge rather than stopping dead. The
          list is inverted, so "top" is the far end of the data — the mask is
          still just a gradient over the viewport, opaque at the bottom. */}
      {/* Reactions fly in over the list, outside the fade so they are never cut. */}
      <ReactionArrivalScope style={{ height: filteredActivities.length ? listMaxHeight : 0, flexShrink: 1, minHeight: 0 }} pointerEvents="box-none">
      <MaskedView
        style={{ height: filteredActivities.length ? listMaxHeight : 0, flexShrink: 1, minHeight: 0 }}
        // box-none, not none: the mask must stay inert but the list underneath
        // has to receive taps and scrolls, or names, avatars and history are dead.
        pointerEvents="box-none"
        maskElement={
          <LinearGradient
            style={{ flex: 1 }}
            colors={["transparent", "#000", "#000"]}
            locations={[0, 0.4, 1]}
          />
        }
      >
        <FlatList
          ref={listRef}
          data={dataReversed}
          renderItem={wallRows(renderItem, "producer-chat")}
          keyExtractor={keyExtractor}
          inverted
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          {...chatListWindow}
          {...holdPlace}
          removeClippedSubviews={false}
          keyboardShouldPersistTaps="handled"
        />
      </MaskedView>
      </ReactionArrivalScope>

      {canSend && isLive ? (
        <View style={{ marginTop: 8 }}>
          <MentionSuggestions
            visible={mentions.showSuggestions}
            suggestions={mentions.suggestions}
            onSelect={mentions.selectMention}
            loading={mentions.loading}
          />
        </View>
      ) : null}
      <View
        ref={composerKeyboard.ref}
        collapsable={false}
        onLayout={composerKeyboard.onLayout}
        className="flex-row items-center mt-2"
        style={{ marginBottom: composerKeyboard.lift, gap: 8 }}
        pointerEvents="box-none"
      >
      <View
        className="flex-row items-center px-3 py-2"
        style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: "rgba(15,15,18,0.7)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.12)" }}
      >
        <TextInput
          ref={inputRef}
          value={message}
          onChangeText={mentions.handleChangeText}
          onSelectionChange={mentions.handleSelectionChange}
          placeholder={
            isLive && canSend ? t("live.saySomething") : t("live.chatUnavailable")
          }
          placeholderTextColor="#8B8D90"
          className="flex-1 text-white text-sm leading-5"
          style={{ minWidth: 0 }}
          editable={canSend && isLive}
          maxLength={CHAT_MAX_LENGTH}
          multiline={false}
          returnKeyType="send"
          onSubmitEditing={handleSend}
        />
        {canSend && isLive ? (
          <LiveChatEmojiButton
            inputRef={inputRef}
            onSelect={(emoji) => {
              setMessage((draft) => draft.length + emoji.length <= CHAT_MAX_LENGTH ? draft + emoji : draft);
              mentions.reset();
            }}
          />
        ) : null}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("liveChat.sendMessage")}
          onPress={handleSend}
          disabled={!message.trim() || !canSend}
          activeOpacity={0.8}
          className="ml-2"
          style={!message.trim() || !canSend ? { opacity: 0.3 } : undefined}
        >
          <ArrowUpCircle color="#fff" size={26} />
        </TouchableOpacity>
      </View>
      {trailing}
      </View>
    </View>
  );
};

/** Individual chat bubble */
const ChatBubble: React.FC<{
  item: ProducerChatActivity;
  onUserPress: (id: string) => void;
  onHold?: (activity: ProducerChatActivity, layout: ChatHoldLayout | null) => void;
  onShowReactors?: (messageId: string) => void;
  me?: string;
}> = memo(
  ({ item, onUserPress, onHold, onShowReactors, me }) => {
    const { t } = useTranslation();
    const displayName = useActivityName(item);
    const avatarUrl = resolveAvatarUrl(item);
    const profileId = resolveProfileId(item);

    const handlePress = useCallback(() => {
      if (profileId) onUserPress(profileId);
    }, [profileId, onUserPress]);

    // Hold a line, measured so the sheet keeps it in view (as viewers get).
    const rowRef = useRef<View>(null);
    const canHold = !!onHold && !!item.id && !item.optimistic;
    const handleHold = useCallback(() => {
      if (!onHold || !item.id) return;
      measureMessageRow(rowRef, layout => onHold(item, layout.width ? layout : null));
    }, [onHold, item]);
    const reactionEntries = useMemo(
      () => Object.entries(item.reactions ?? {}).filter(([, who]) => who?.length > 0),
      [item.reactions],
    );
    useReactionHost(item.id);

    switch (item.status) {
      case StreamActivityType.MESSAGE: {
        return (
          <Pressable
            ref={rowRef}
            collapsable={false}
            onLongPress={canHold ? handleHold : undefined}
            delayLongPress={300}
            disabled={!canHold}
            className="mb-1.5 py-0.5 self-start max-w-[92%]"
          >
          <View className="flex-row items-start">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} onLongPress={canHold ? handleHold : undefined} delayLongPress={300} activeOpacity={0.7} className="mr-1.5 mt-0.5">
              <Avatar uri={avatarUrl} size={28} radius={14} name={displayName} />
            </TouchableOpacity>
            <Text className={`text-white text-[15px] leading-[21px] flex-1 flex-shrink ${item.optimistic ? "opacity-60" : ""}`} style={onVideo}>
              <Text
                className="font-bold"
                style={{ color: colorForUser(displayName) }}
                onPress={handlePress}
                onLongPress={canHold ? handleHold : undefined}
              >
                {displayName}
              </Text>{" "}{item.meta?.content}
            </Text>
          </View>
          {reactionEntries.length > 0 && item.id ? (
            <View className="mt-1 flex-row flex-wrap gap-1" style={{ marginLeft: 34 }}>
              {reactionEntries.map(([emoji, who]) => (
                <Pressable
                  key={emoji}
                  disabled={!onShowReactors}
                  onPress={() => { if (item.id) onShowReactors?.(item.id); }}
                  onLongPress={canHold ? handleHold : undefined}
                  delayLongPress={300}
                  hitSlop={6}
                  className="flex-row items-center rounded-full px-1.5 py-0.5"
                  style={{ backgroundColor: "rgba(0,0,0,0.35)" }}
                >
                  <ReactionGlyph messageId={item.id!} emoji={emoji} addresses={who} me={me} size={11} />
                  {who.length > 1 ? <View style={{ marginLeft: 3 }}><RollingCount value={who.length} style={{ ...onVideo, color: "#fff", fontSize: 10 }} /></View> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
          </Pressable>
        );
      }
      case StreamActivityType.REACTION:
        return (
          <Text className="text-white/90 text-[12px] mb-1.5" onPress={handlePress}>
            <Text className="font-semibold">{displayName}</Text>{" "}
            {t("liveViewer.sentAmount", { amount: `${item.meta?.taps}x ${item.meta?.emoji}` })}
          </Text>
        );
      case StreamActivityType.TIP: {
        return (
          <View className="flex-row items-center mb-1.5 py-0.5 self-start max-w-[85%]">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} className="mr-1.5">
              <Avatar uri={avatarUrl} size={18} name={displayName} />
            </TouchableOpacity>
            <Text className="text-white text-[11px] font-semibold" onPress={handlePress}>
              {displayName}
            </Text>
            <Text className="text-white/70 text-[11px] ml-1">
              {t("live.tippedAmount", { amount: item.meta?.amount })} <DhbCoin />
            </Text>
          </View>
        );
      }
      case StreamActivityType.START:
        return (
          <View className="mb-1.5 self-start">
            <Text className="text-white/50 text-[10px]" style={onVideo}>
              {t("live.streamStarted")}
            </Text>
          </View>
        );
      case StreamActivityType.END:
        return (
          <View className="mb-1.5 self-start">
            <Text className="text-white/50 text-[10px]" style={onVideo}>
              {t("live.streamEnded")}
            </Text>
          </View>
        );
      case "SYSTEM": {
        if (item.meta?.kind === "follow") {
          return (
            <TouchableOpacity onPress={handlePress} className="flex-row items-center self-start mb-1.5 py-0.5">
              <Avatar uri={avatarUrl} size={20} name={displayName} />
              <Text className="text-white text-[13px] ml-1.5 flex-shrink">
                {t("liveOverlay.newFollower", { name: displayName })}
              </Text>
            </TouchableOpacity>
          );
        }
        // One viewer gave another channel points.
        if (item.meta?.kind === "pointsGift") {
          return (
            <View className="flex-row items-center mb-1.5 py-0.5 self-start max-w-[88%]" testID="producer-chat-points-gift">
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} className="mr-1.5">
                <Avatar uri={avatarUrl} size={18} name={displayName} />
              </TouchableOpacity>
              <PointsIcon size={12} color="rgba(255,255,255,0.85)" />
              <Text className="text-white text-[11px] ml-1 flex-shrink" numberOfLines={2}>
                <Text className="font-semibold" onPress={handlePress}>{displayName}</Text>{" "}
                <Text style={{ color: "rgba(255,255,255,0.7)" }}>
                  {t("livePoints.give.chatLine", { amount: formatCount(Number(item.meta?.pointsAmount) || 0), name: String(item.meta?.recipientName || "") })}
                </Text>
              </Text>
            </View>
          );
        }
        // A viewer spent channel points on one of your rewards.
        if (item.meta?.kind !== "reward") return null;
        return (
          <View className="flex-row items-start mb-1.5 py-0.5 self-start max-w-[88%]" testID="producer-chat-reward">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} className="mr-1.5">
              <Avatar uri={avatarUrl} size={18} name={displayName} />
            </TouchableOpacity>
            <View className="flex-1 flex-shrink">
              <View className="flex-row items-center" style={{ gap: 4 }}>
                <PointsIcon size={12} color="rgba(255,255,255,0.85)" />
                <Text className="text-white text-[11px] flex-shrink" numberOfLines={2}>
                  <Text className="font-semibold" onPress={handlePress}>{displayName}</Text>{" "}
                  <Text style={{ color: "rgba(255,255,255,0.7)" }}>{t("livePoints.chatRedeemedShort")}</Text>{" "}
                  <Text className="font-semibold">{item.meta?.rewardTitle}</Text>
                </Text>
              </View>
              {item.meta?.content ? (
                <Text className="text-white/80 text-[11px] mt-0.5" numberOfLines={3}>{item.meta.content}</Text>
              ) : null}
            </View>
          </View>
        );
      }
      default:
        return null;
    }
  },
  (prev, next) =>
    prev.onUserPress === next.onUserPress &&
    prev.onHold === next.onHold &&
    prev.onShowReactors === next.onShowReactors &&
    prev.me === next.me &&
    sameActivity(prev.item, next.item),
);

export default memo(ProducerFloatingChat);
