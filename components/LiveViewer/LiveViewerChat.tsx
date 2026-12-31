import { measureMessageRow } from "../Chat/measureMessageRow";
import { formatCount } from '../../libs/format-count';
import { outsideImage } from "../../libs/outside-image";
import { translateCopy as _translateCopy } from "../../i18n/copy";
import { DhbCoin } from "../common/DhbCoin";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import SwipeToReply, { type SwipeAway } from "../Chat/SwipeToReply";
import { useSwipeChatAway } from "../../hooks/useSwipeChatAway";
import { LiveChatAwayTab } from "./LiveChatAwayTab";
import { View, Text, FlatList, Pressable, TouchableOpacity } from "react-native";
import { ReactionArrivalScope, ReactionGlyph, RollingCount, useReactionHost } from "../ChatReactions/ReactionArrival";
import { Image } from "expo-image";
import { StreamActivityType } from "../../services/enums/livestream.enum";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { PointsIcon } from "./PointsIcon";
import { starterRewardName } from "./useRewardNames";
import Avatar from "../common/Avatar";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { renderLinkEmojis } from "../common/LinkEmoji";
import { expandEmojiTokens } from "../common/EmojiText";
import { TEXT_SHADOW } from "../common/ViewerChrome";
import { claimFlight, currentFlight, reportRow, setChatAnchor, subscribeFlight, type Flight } from "../../libs/liveChatFlight";
import { useTranslation } from "../../hooks/useTranslation";
import { useTranslation as useI18n } from "react-i18next";
import TranslateButton, { type TranslateToggle } from "../ui/TranslateButton";
import { stripBold } from "../../libs/bold-markup";
import { usePersonName } from "../../hooks/usePersonName";
import { useHoldChatPlace } from "../../hooks/useHoldChatPlace";
import { useHoldDragClear } from "../../hooks/useHoldDragClear";
import { UnreadJumpButton } from "../DM/UnreadJump";
import { chatListWindow } from "../../libs/chatListWindow";
import NameBadge from "../common/NameBadge";
import { WhaleBeat, WhaleLight } from "../common/WhaleLight";
import { greetedArrivals, isWhale } from "../../libs/whale";
import { wallRows } from "../common/RowWall";

/**
 * Messages ride the picture, not a pill.
 *
 * Each line used to sit in its own dark rounded box, which over a
 * broadcast reads as a stack of little cards rather than as a room
 * talking. The shade at the foot of the frame and this shadow carry the
 * legibility the boxes were carrying — the same arrangement the web
 * viewer's overlay chat uses.
 */
const MESSAGE_TEXT = { color: "#FFFFFF", ...TEXT_SHADOW } as const;

/** Shared shape for the `userReferenceProjection` returned by both socket events and REST activities. */
export interface UserReference {
  address?: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  followers?: number;
  followings?: number;
  sentTips?: number;
  receivedTips?: number;
  createdAt?: string;
  isPrivate?: boolean;
  hideFollowers?: boolean;
  badgeBalance?: number;
  badgeLock?: { tier: string; requirement: number } | null;
  hideBadgeAndBalance?: boolean;
  /** Badges from this stream's creator: hype, event, watch-time and chat milestones. */
  creatorBadges?: { id: string; name: string; emoji: string }[];
}

export interface ChatActivity {
  id?: string;
  /** List key for a line made on this phone; never a message id. */
  rowKey?: string;
  status: StreamActivityType | "SYSTEM";
  address?: string;
  createdAt?: number;
  /** Full user reference from socket `user` / REST `account` field. */
  user?: UserReference;
  meta?: Record<string, any> & {
    username?: string;
    content?: string;
    gifUrl?: string;
    amount?: number;
    avatarImageUrl?: string;
    message?: string;
  };
  optimistic?: boolean;
  /** The line this one answers, quoted above it. */
  replyTo?: { name: string; content: string };
  /** emoji -> addresses that used it. */
  reactions?: Record<string, string[]>;
}

/** Where the held line sits on screen, so the hold sheet can leave it bright. */
export interface ChatHoldLayout { x: number; y: number; width: number; height: number }

interface LiveViewerChatProps {
  fillPanel?: boolean;
  /** Lines fade out across the top 15% as they rise. */
  fade?: boolean;
  overlayHeight?: number;
  /**
   * A long press on a line: Translate / Show original when the line is in
   * another language, plus the moderation actions for the stream's creator
   * and the moderators they appointed.
   */
  onHold?: (activity: ChatActivity, translate?: TranslateToggle, layout?: ChatHoldLayout) => void;
  onReply?: (activity: ChatActivity) => void;
  activities: ChatActivity[];
  /** A line is held: the list must not scroll while it slides up under the finger. */
  holding?: boolean;
  /** The reader's wallet, lower case. With `onShowReactors`, a reaction on their own line opens who left it. */
  myAddress?: string;
  onShowReactors?: (messageId: string) => void;
  /** A line a copied message link opened on: scrolled to and lit for a few seconds. */
  highlightId?: string | null;
  /** Hold still near the top of the chat, then drag: clears the screen. */
  onClearScreen?: () => void;
}

/** Light name colors stay legible on the dark video scrim. */
const USERNAME_PALETTE = [
  "#96E6FF", "#FFD3A6", "#9EF4CE", "#E1C5FF", "#FFBBD5", "#FFEB96",
];

export const colorForUser = (key?: string): string => {
  if (!key) return "#e5e7eb";
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return USERNAME_PALETTE[hash % USERNAME_PALETTE.length];
};

/** The best display name from an activity's user ref or meta fallback; looked up by address when neither has one. */
const useActivityName = (a: ChatActivity): string =>
  usePersonName(a.user?.address || a.address, { displayName: a.user?.displayName, username: a.user?.username || a.meta?.username }, _translateCopy("copy.04f8996da763", { defaultValue: "user" }));

/**
 * Resolve the best avatar from an activity, as something fetchable.
 *
 * The API never hands a URL out here. `userReferenceProjection` carries the
 * stored path — `avatars/0x....jpg` — and the livechat sender lookup carries
 * that path prefixed onto the API host, which 404s because only the CDN holds
 * the objects. Either one reaches <Image> with nothing it can fetch, so every
 * face in the chat fell back to its initial the moment you joined a stream.
 * getAvatarUrl re-bases both onto the CDN, the way every other avatar in the
 * app is resolved.
 */
const resolveAvatarUrl = (a: ChatActivity): string =>
  getAvatarUrl(a.user?.avatarImageUrl || a.meta?.avatarImageUrl);

/** Resolve the best identifier to open a profile sheet (prefer username, fallback address). */
const resolveProfileId = (a: ChatActivity): string | undefined =>
  a.user?.username || a.user?.address || a.meta?.username || a.address;

interface ChatBubbleProps {
  a: ChatActivity;
  onUserPress: (identifier: string) => void;
  onHold?: (activity: ChatActivity, translate?: TranslateToggle, layout?: ChatHoldLayout) => void;
  /** Set on the reader's own lines only. */
  onShowReactors?: (messageId: string) => void;
  /** The reader's wallet, so their own reaction gets the bigger moment. */
  me?: string;
}

/** Every line keeps its face in this column, so all the words start on one edge. */
const FACE_COLUMN = { width: 28, marginRight: 6, alignItems: "center" } as const;

const ChatBubble: React.FC<ChatBubbleProps> = memo(({ a, onUserPress, onHold, onShowReactors, me }) => {
  const { t } = useI18n();
  const displayName = useActivityName(a);
  const avatarUrl = resolveAvatarUrl(a);
  const profileId = resolveProfileId(a);
  // Same badge a comment row draws: balance and grandfathered lock together,
  // nothing when the holder hides it.
  const badgeImg = useMemo(
    () => (a.user && !a.user.hideBadgeAndBalance ? getBadgeUrlFor(a.user) : undefined),
    [a.user],
  );
  const whale = useMemo(() => isWhale(a.user), [a.user]);
  const [justCame] = useState(() => Date.now() - (a.createdAt ?? 0) < 6000);
  // Earned from this stream's creator (at most three): emoji beside the name.
  const creatorBadges = useMemo(() => {
    const list = (a.user?.creatorBadges ?? []).filter((b) => b && typeof b.emoji === "string" && b.emoji).slice(0, 3);
    return list.length ? { emojis: list.map((b) => b.emoji.slice(0, 16)).join(""), label: list.map((b) => b.name).join(", ") } : null;
  }, [a.user?.creatorBadges]);
  const texts = useMemo(() => ({ content: a.status === StreamActivityType.MESSAGE && !a.meta?.gifUrl ? a.meta?.content || '' : '' }), [a.status, a.meta?.gifUrl, a.meta?.content]);
  const translation = useTranslation(texts, undefined, 'chat', true);

  const handlePress = useCallback(() => {
    if (profileId) onUserPress(profileId);
  }, [profileId, onUserPress]);

  // Hold a line for reactions, Reply, Copy, Translate and (for the creator)
  // moderation. 300ms, and measured so the sheet keeps the line lit.
  const rowRef = useRef<View>(null);
  const handleHold = useCallback(() => {
    if (!onHold) return;
    const translate = translation.shouldShow
      ? { isTranslated: translation.isTranslated, toggle: translation.isTranslated ? translation.handleShowOriginal : translation.handleTranslate }
      : undefined;
    measureMessageRow(rowRef, layout => onHold(a, translate, layout.width ? layout : undefined));
  }, [onHold, a, translation.shouldShow, translation.isTranslated, translation.handleShowOriginal, translation.handleTranslate]);
  const reactionEntries = useMemo(
    () => Object.entries(a.reactions ?? {}).filter(([, who]) => who?.length > 0),
    [a.reactions],
  );
  useReactionHost(a.id);

  switch (a.status) {
    case StreamActivityType.MESSAGE:
      return (
        <Pressable
          ref={rowRef}
          collapsable={false}
          onLongPress={onHold ? handleHold : undefined}
          delayLongPress={300}
          disabled={!onHold}
          className="mb-1.5 py-0.5 self-start max-w-[92%] flex-row items-start"
        >
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} onLongPress={onHold ? handleHold : undefined} delayLongPress={300} activeOpacity={0.7} className="mt-0.5" style={FACE_COLUMN}>
            <Avatar uri={avatarUrl} size={28} radius={14} name={displayName} />
          </TouchableOpacity>
          <View className="flex-1 flex-shrink">
          {a.replyTo ? (
            <Text numberOfLines={1} style={{ ...TEXT_SHADOW, color: "rgba(255,255,255,0.6)" }} className="text-[11px] mb-0.5">
              {"\u21B3 "}<Text className="font-semibold">{a.replyTo.name}</Text>{a.replyTo.content ? ` ${stripBold(a.replyTo.content)}` : ""}
            </Text>
          ) : null}
          <View>
          <Text style={MESSAGE_TEXT} className="text-[15px] leading-[21px]">
            <Text
              className="font-bold"
              style={{ color: colorForUser(displayName) }}
              onPress={handlePress}
              // The name is its own press target, so it has to take the hold
              // too; holding a name used to do nothing at all.
              onLongPress={onHold ? handleHold : undefined}
            >
              {displayName}
              <NameBadge address={a.user?.address || a.address} badge={badgeImg} size={15} inline />
              {creatorBadges ? <Text accessibilityLabel={creatorBadges.label} style={{ fontSize: 12 }}>{" "}{creatorBadges.emojis}</Text> : null}{" "}
            </Text>
            {!a.meta?.gifUrl ? <Text style={{ color: '#FFFFFF' }}>{expandEmojiTokens(renderLinkEmojis(translation.isTranslated ? translation.translatedTexts.content : a.meta?.content, { onLongPress: onHold ? handleHold : undefined }))}</Text> : null}
          </Text>
          {whale ? <WhaleLight name={displayName} className="text-[15px] leading-[21px] font-bold"><NameBadge address={a.user?.address || a.address} badge={badgeImg} size={15} inline /></WhaleLight> : null}
          </View>
          {a.meta?.gifUrl ? <Image source={{ uri: outsideImage(a.meta.gifUrl) }} style={{ width: 160, height: 120, borderRadius: 8, marginTop: 4 }} contentFit="cover" /> : null}
          {translation.shouldShow && (
            <TranslateButton
              isTranslated={translation.isTranslated}
              isLoading={translation.isLoading}
              detectedLanguage={translation.sourceLang}
              onTranslate={translation.handleTranslate}
              onShowOriginal={translation.handleShowOriginal}
              statusOnly
              offer={!!translation.translatedTexts.content}
            />
          )}
          {reactionEntries.length > 0 ? (
            <View className="mt-1 flex-row flex-wrap gap-1">
              {reactionEntries.map(([emoji, who]) => (
                <Pressable
                  key={emoji}
                  disabled={!onShowReactors || !a.id}
                  onPress={() => { if (a.id) onShowReactors?.(a.id); }}
                  onLongPress={onHold ? handleHold : undefined}
                  delayLongPress={300}
                  hitSlop={6}
                  className="flex-row items-center rounded-full px-1.5 py-0.5"
                  style={{ backgroundColor: "rgba(0,0,0,0.35)" }}
                >
                  {a.id ? <ReactionGlyph messageId={a.id} emoji={emoji} addresses={who} me={me} size={12} /> : <Text style={{ fontSize: 12 }}>{emoji}</Text>}
                  {who.length > 1 ? <View style={{ marginLeft: 3 }}><RollingCount value={who.length} style={{ ...TEXT_SHADOW, color: "#fff", fontSize: 11 }} /></View> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
          </View>
        </Pressable>
      );

    case StreamActivityType.JOINED:
      return (
        <View className="mb-1 self-start flex-row items-center">
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} style={FACE_COLUMN}>
            <Avatar uri={avatarUrl} size={16} name={displayName} />
          </TouchableOpacity>
          {whale ? (
            <Pressable onPress={handlePress} className="flex-row items-center">
              <View>
                <Text numberOfLines={1} style={MESSAGE_TEXT} className="text-[14px] leading-[20px] font-bold">{displayName}</Text>
                <WhaleLight name={displayName} className="text-[14px] leading-[20px] font-bold" />
              </View>
              {justCame
                ? <WhaleBeat><NameBadge address={a.user?.address || a.address} badge={badgeImg} size={17} lineHeight={20} /></WhaleBeat>
                : <NameBadge address={a.user?.address || a.address} badge={badgeImg} size={17} lineHeight={20} />}
              <Text className="text-white/60 text-[12px] ml-1.5">{t("liveViewer.joined")}</Text>
            </Pressable>
          ) : (
          <Text className="text-white/40 text-[11px]">
            <Text onPress={handlePress} className="font-medium">
              {displayName}
            </Text>{" "}
            {t("liveViewer.joined")}
          </Text>
          )}
        </View>
      );

    case StreamActivityType.LEFT:
      return (
        <View className="mb-1 self-start flex-row items-center">
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} style={FACE_COLUMN}>
            <Avatar uri={avatarUrl} size={16} name={displayName} />
          </TouchableOpacity>
          <Text className="text-white/40 text-[11px]">
            <Text onPress={handlePress} className="font-medium">
              {displayName}
            </Text>{" "}
            {t("liveViewer.leftStream")}
          </Text>
        </View>
      );

    case StreamActivityType.REACTION:
        return (
          <View className="mb-1.5 self-start max-w-[92%] flex-row items-center">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} style={FACE_COLUMN}>
              <Avatar uri={avatarUrl} size={16} name={displayName} />
            </TouchableOpacity>
            <Text className="text-white/90 text-[12px] flex-shrink" onPress={handlePress}>
              <Text className="font-semibold">{displayName}</Text>{" "}
              {t("liveViewer.sentAmount", { amount: `${a.meta?.taps}x ${a.meta?.emoji}` })}
            </Text>
          </View>
        );
      case StreamActivityType.TIP: {
      const amt = a.meta?.amount || 0;
      return (
        <View className="mb-1.5 py-0.5 self-start max-w-[85%] flex-row items-start">
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} className="mt-0.5" style={FACE_COLUMN}>
            <Avatar uri={avatarUrl} size={20} name={displayName} />
          </TouchableOpacity>
          <View className="flex-1 flex-shrink">
            <Text className="text-white text-[12px] font-semibold">
              <Text onPress={handlePress}>
                {displayName}
              </Text>{" "}
              {t("liveViewer.sentAmount", { amount: amt.toLocaleString() })} <DhbCoin />
            </Text>
            {a.meta?.message ? (
              <Text style={{ color: 'rgba(255,255,255,0.7)' }} className="text-[11px] mt-0.5">
                {a.meta.message}
              </Text>
            ) : null}
          </View>
        </View>
      );
    }

    case StreamActivityType.START:
      return (
        <View className="mb-1 self-start" style={{ paddingLeft: FACE_COLUMN.width + FACE_COLUMN.marginRight }}>
          <Text className="text-white/70 text-[11px] font-semibold">
            {t("liveViewer.liveStarted")}
          </Text>
        </View>
      );

    case StreamActivityType.END:
      return (
        <View className="mb-1 self-start" style={{ paddingLeft: FACE_COLUMN.width + FACE_COLUMN.marginRight }}>
          <Text className="text-white/50 text-[11px]">
            {t("liveViewer.streamHasEnded")}
          </Text>
        </View>
      );

    case "SYSTEM": {
      if (a.meta?.kind === "follow") {
        return (
          <TouchableOpacity onPress={handlePress} className="flex-row items-center self-start mb-1.5 py-0.5">
            <View style={FACE_COLUMN}>
              <Avatar uri={avatarUrl} size={20} name={displayName} />
            </View>
            <Text className="text-white text-[13px] flex-shrink">
              {t("liveOverlay.newFollower", { name: displayName })}
            </Text>
          </TouchableOpacity>
        );
      }
      // One viewer gave another channel points.
      if (a.meta?.kind === "pointsGift") {
        return (
          <View className="mb-1.5 py-0.5 self-start max-w-[85%] flex-row items-center" testID="live-chat-points-gift">
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} style={FACE_COLUMN}>
              <Avatar uri={avatarUrl} size={20} name={displayName} />
            </TouchableOpacity>
            <PointsIcon size={12} color="rgba(255,255,255,0.8)" />
            <Text className="text-white text-[12px] ml-1 flex-shrink">
              <Text onPress={handlePress} className="font-semibold">{displayName}</Text>{" "}
              <Text style={{ color: "rgba(255,255,255,0.7)" }}>
                {t("livePoints.give.chatLine", { amount: formatCount(Number(a.meta?.pointsAmount) || 0), name: String(a.meta?.recipientName || "") })}
              </Text>
            </Text>
          </View>
        );
      }
      // A viewer spent channel points on one of the creator's rewards.
      if (a.meta?.kind !== "reward") return null;
      return (
        <View className="mb-1.5 py-0.5 self-start max-w-[85%] flex-row items-start" testID="live-chat-reward">
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={displayName} onPress={handlePress} activeOpacity={0.7} className="mt-0.5" style={FACE_COLUMN}>
            <Avatar uri={avatarUrl} size={20} name={displayName} />
          </TouchableOpacity>
          <View className="flex-1 flex-shrink">
            <View className="flex-row items-center flex-wrap" style={{ gap: 4 }}>
              <PointsIcon size={12} color="rgba(255,255,255,0.8)" />
              <Text className="text-white text-[12px]">
                <Text onPress={handlePress} className="font-semibold">{displayName}</Text>{" "}
                <Text style={{ color: "rgba(255,255,255,0.7)" }}>{t("livePoints.chatRedeemedShort")}</Text>{" "}
                <Text className="font-semibold">{starterRewardName(a.meta?.rewardTitle ?? "", t)}</Text>
              </Text>
            </View>
            {a.meta?.content ? (
              <Text style={{ color: "rgba(255,255,255,0.7)" }} className="text-[11px] mt-0.5">
                {a.meta.content}
              </Text>
            ) : null}
          </View>
        </View>
      );
    }

    default:
      return null;
  }
});

// Every line keeps one key for its whole life, so a like burst growing or the
// oldest lines being trimmed never remounts (and re-animates) the lines around it.
const localKeys = new WeakMap<ChatActivity, string>();
let localKeyCount = 0;
function chatLineKey(a: ChatActivity): string {
  if (a.id) return `id:${a.id}`;
  if (a.rowKey) return a.rowKey;
  // The stream-start line is rebuilt every render.
  if (a.status === StreamActivityType.START) return "start";
  let key = localKeys.get(a);
  if (!key) {
    localKeyCount += 1;
    // exact-number: a list key, never shown
    key = `local:${a.status}:${localKeyCount}`;
    localKeys.set(a, key);
  }
  return key;
}

/**
 * A line that arrives while the chat is open glides up into place; a tip also
 * glows for a beat, the same landing a tip message gets under a post.
 */
const LandIn = memo(function LandIn({ lineKey, landed, glow, children }: { lineKey: string; landed: Set<string>; glow: boolean; children: React.ReactNode }) {
  // Once each. Rows leave and rejoin the list as it scrolls, and fading in
  // again every time made the chat flicker under the finger.
  const again = useRef(landed.has(lineKey)).current;
  const rise = useSharedValue(again ? 1 : 0);
  const shine = useSharedValue(glow && !again ? 1 : 0);
  useEffect(() => {
    if (again) return;
    landed.add(lineKey);
    rise.value = withSpring(1, { damping: 28, stiffness: 200 });
    if (glow) shine.value = withDelay(200, withTiming(0, { duration: 1600 }));
  }, [again, glow, landed, lineKey, rise, shine]);
  // Fades in where it lands. No slide: a line still sliding was drawn over
  // the line above it.
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, rise.value * 1.5),
    shadowColor: "#FFFFFF",
    shadowOpacity: shine.value * 0.7,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
});

/**
 * Your own line, when it is the one just sent: it stays hidden while its copy
 * flies in from the box (LiveChatFlyer), tells the copy where it is, and
 * shows the moment the copy lands, so the line is never drawn twice.
 */
const FlightLand = memo(function FlightLand({ flight, children }: { flight: Flight; children: React.ReactNode }) {
  const ref = useRef<View>(null);
  const shown = useSharedValue(currentFlight()?.id === flight.id ? 0 : 1);
  useEffect(() => {
    const reveal = () => { shown.value = 1; };
    const unsub = subscribeFlight((f) => { if (!f || f.id !== flight.id || f.done) reveal(); });
    if (currentFlight()?.id !== flight.id) reveal();
    // Never leave your line hidden, whatever happens to the copy.
    const fallback = setTimeout(reveal, 1500);
    return () => { unsub(); clearTimeout(fallback); };
  }, [flight.id, shown]);
  const onLayout = useCallback(() => {
    ref.current?.measureInWindow((x, y) => reportRow(flight.id, { x, y }));
  }, [flight.id]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View ref={ref} collapsable={false} onLayout={onLayout} style={style}>
      {children}
    </Animated.View>
  );
});

interface ChatRowProps extends ChatBubbleProps {
  lineKey: string;
  /** Already there when the chat opened. */
  settled: boolean;
  landed: Set<string>;
  flight?: Flight;
  highlighted: boolean;
  onReply?: (activity: ChatActivity) => void;
  holding: boolean;
  /** Phone viewer: a long swipe on a line puts the whole chat away. */
  away?: SwipeAway;
}

/** One row of the list. A new line redraws only itself, not every row around it. */
const ChatRow = memo(function ChatRow({ a, lineKey, settled, landed, flight, highlighted, onUserPress, onHold, onReply, holding, away, onShowReactors, me }: ChatRowProps) {
  const plain = <ChatBubble a={a} onUserPress={onUserPress} onHold={onHold} onShowReactors={onShowReactors} me={me} />;
  const lit = highlighted
    ? <View style={{ backgroundColor: "rgba(255,213,74,0.22)", borderRadius: 10 }}>{plain}</View>
    : plain;
  const bubble = onReply && a.status === StreamActivityType.MESSAGE && a.id && !a.optimistic
    ? <SwipeToReply onReply={onReply} payload={a} enabled={!holding} away={away}>{lit}</SwipeToReply>
    : lit;
  if (settled) return bubble;
  if (flight) return <FlightLand flight={flight}>{bubble}</FlightLand>;
  return <LandIn lineKey={lineKey} landed={landed} glow={a.status === StreamActivityType.TIP}>{bubble}</LandIn>;
});

const LiveViewerChat: React.FC<LiveViewerChatProps> = ({ activities, onHold, onReply, holding = false, myAddress, onShowReactors, highlightId = null, fillPanel, fade = true, overlayHeight = 220, onClearScreen }) => {
  const listRef = useRef<FlatList<ChatActivity> | null>(null);
  const holdPlace = useHoldChatPlace();
  // A short chat is only as tall as its lines: the empty space above them
  // belongs to the picture, so a swipe there moves to the next live.
  const [linesHeight, setLinesHeight] = useState<number | null>(null);
  const short = linesHeight != null && linesHeight < overlayHeight;
  const { showUserProfile } = useUserProfileSheet();
  const { gesture: clearGesture, defer } = useHoldDragClear(short ? linesHeight : overlayHeight, onClearScreen);
  // Only over the picture, where the chat covers something. The same places that can clear the screen.
  const canPutAway = !fillPanel && !!onClearScreen;
  const { gone, swipe, gesture: awayGesture, style: awayStyle, bringBack } = useSwipeChatAway(canPutAway && !holding);
  const chatGone = useRef(gone);
  chatGone.current = gone;
  const overPicture = useMemo(
    () => (clearGesture && awayGesture ? Gesture.Race(clearGesture, awayGesture) : clearGesture ?? awayGesture),
    [clearGesture, awayGesture],
  );
  const holdLine = useCallback((...held: Parameters<NonNullable<typeof onHold>>) => {
    if (!defer(() => onHold?.(...held))) onHold?.(...held);
  }, [defer, onHold]);

  const handleUserPress = useCallback(
    (identifier: string) => {
      showUserProfile(identifier, { initialHeightPct: 0.4, source: "live-chat" } as any);
    },
    [showUserProfile]
  );

  // Keep viewer arrivals alongside messages and stream milestones. A viewer's
  // arrival shows once: reconnects re-send JoinStream (after a LEFT), and both
  // the viewer and the producer screen feed this list.
  const filteredActivities = useMemo(() => {
    const arrivals = new Set<string>();
    const greeted = greetedArrivals(activities);
    return activities.filter((a) => {
      if (a.status === StreamActivityType.JOINED) {
        const who = (a.address || a.user?.address || a.user?.username || a.meta?.username || "").toLowerCase();
        if (!who) return true;
        if (greeted.has(who)) return greeted.get(who) === a;
        if (arrivals.has(who)) return false;
        arrivals.add(who);
        return true;
      }
      return (
        a.status === StreamActivityType.MESSAGE ||
        a.status === StreamActivityType.REACTION ||
        a.status === StreamActivityType.TIP ||
        (a.status === "SYSTEM" && (a.meta?.kind === "follow" || a.meta?.kind === "reward" || a.meta?.kind === "pointsGift")) ||
        a.status === StreamActivityType.START ||
        a.status === StreamActivityType.END
      );
    });
  }, [activities]);

  const reversed = useMemo(
    () => filteredActivities.slice().reverse(),
    [filteredActivities]
  );

  const keyExtractor = useCallback((a: ChatActivity) => chatLineKey(a), []);

  // Lines already there when the chat opened don't animate; later ones land.
  const seen = useRef<Set<string> | null>(null);
  if (seen.current == null) seen.current = new Set(reversed.map((a) => keyExtractor(a)));

  const landed = useRef(new Set<string>());

  // Your sent line that a flight from the box lands on (claimed once, by key).
  const flights = useRef(new Map<string, Flight>());

  // Where the newest line goes, for the copy flying in from the box: the
  // list's bottom padding (4) plus a line's own bottom margin (8).
  const anchorRef = useRef<View>(null);
  useEffect(() => {
    setChatAnchor((cb) => {
      const node = anchorRef.current;
      if (!node || chatGone.current) { cb(null); return; }
      node.measureInWindow((x, y, width) => cb(width ? { x, y, width } : null));
    });
    return () => setChatAnchor(null);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: ChatActivity }) => {
      const mine = !!myAddress && String(item.user?.address || item.address || "").toLowerCase() === myAddress;
      const key = keyExtractor(item);
      const settled = seen.current!.has(key);
      let flight = flights.current.get(key);
      if (!settled && !flight && mine && item.status === StreamActivityType.MESSAGE && !item.meta?.gifUrl) {
        const claimed = claimFlight(String(item.meta?.content || ""));
        if (claimed) { flight = claimed; flights.current.set(key, claimed); }
      }
      return (
        <ChatRow
          a={item}
          lineKey={key}
          settled={settled}
          landed={landed.current}
          flight={flight}
          highlighted={!!highlightId && item.id === highlightId}
          onUserPress={handleUserPress}
          onHold={onHold && holdLine}
          onReply={onReply}
          holding={holding}
          away={swipe}
          onShowReactors={mine ? onShowReactors : undefined}
          me={myAddress}
        />
      );
    },
    [handleUserPress, onHold, holdLine, onReply, holding, swipe, keyExtractor, myAddress, onShowReactors, highlightId]
  );

  // A line you just sent always comes into view, even when you had scrolled
  // back through older lines.
  const newestKey = reversed[0] ? keyExtractor(reversed[0]) : null;
  const newestMine = !!myAddress && !!reversed[0] &&
    String(reversed[0].user?.address || reversed[0].address || "").toLowerCase() === myAddress;
  useEffect(() => {
    if (!newestKey || !newestMine || seen.current!.has(newestKey)) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [newestKey, newestMine]);

  // Bring the linked line into view.
  useEffect(() => {
    if (!highlightId) return;
    const index = reversed.findIndex((a) => a.id === highlightId);
    if (index < 0) return;
    const timer = setTimeout(() => {
      try { listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }); } catch { /* not measured yet */ }
    }, 250);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId]);

  // A drag that starts on the chat scrolls the chat, never the page. On Android
  // the gaps, avatars and the space beside a short line are see-through to
  // gestures, so those drags reached the picture's own swipe to the next live;
  // and a nested list hands its leftover movement to the pager around it. As a
  // gesture of its own the list takes the whole drag. A chat with nothing to
  // scroll stays out of the way.
  const scrollable = !!fillPanel || (linesHeight != null && !short);
  const scrollGesture = useMemo(
    () => Gesture.Native().enabled(scrollable).disallowInterruption(true),
    [scrollable],
  );

  // Scrolled back through older lines: the same moment the list holds its place.
  const readingBack = !!holdPlace.maintainVisibleContentPosition && scrollable;
  const toNewest = useCallback(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), []);

  const list = (
    <GestureDetector gesture={scrollGesture}>
      <FlatList
        ref={listRef}
        data={reversed}
        renderItem={wallRows(renderItem, "live-viewer-chat")}
        keyExtractor={keyExtractor}
        className="px-4"
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 4 }}
        initialNumToRender={15}
        {...chatListWindow}
        {...holdPlace}
        removeClippedSubviews={false}
        inverted
        onScrollToIndexFailed={() => {}}
        onContentSizeChange={fillPanel ? undefined : (_width, lines) => setLinesHeight(Math.min(1000, Math.ceil(lines)))}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!holding}
        showsVerticalScrollIndicator={false}
      />
    </GestureDetector>
  );
  return (
    <ReactionArrivalScope style={fillPanel ? { flex: 1, minHeight: 0 } : { height: short ? linesHeight : overlayHeight, flexShrink: 1, minHeight: 0 }} pointerEvents="box-none">
      {fillPanel ? list : (
        <Animated.View style={[{ flex: 1 }, awayStyle]} pointerEvents={gone ? "none" : "box-none"} accessibilityElementsHidden={gone} importantForAccessibility={gone ? "no-hide-descendants" : "auto"}>
        <MaskedView
          pointerEvents="box-none"
          style={{ flex: 1 }}
          maskElement={<LinearGradient style={{ flex: 1 }} colors={fade && !short ? ["transparent", "#000", "#000"] : ["#000", "#000", "#000"]} locations={[0, 0.15, 1]} />}
        >
          {overPicture ? (
            <GestureDetector gesture={overPicture}>
              <View collapsable={false} pointerEvents="box-none" style={{ flex: 1 }}>{list}</View>
            </GestureDetector>
          ) : list}
        </MaskedView>
        </Animated.View>
      )}
      <View ref={anchorRef} collapsable={false} pointerEvents="none"
        style={{ position: "absolute", left: 16, right: 16, bottom: 12, height: 1 }} />
      {/* Beside the last line while you read back: one tap returns to the newest. */}
      <View pointerEvents="box-none" style={{ position: "absolute", right: 4, bottom: 8 }}>
        <UnreadJumpButton show={readingBack && !holding && !gone} up={false} count={0} onPress={toNewest} />
      </View>
      {gone ? <LiveChatAwayTab activities={activities} me={myAddress} onOpen={bringBack} /> : null}
    </ReactionArrivalScope>
  );
};

export default memo(LiveViewerChat);
