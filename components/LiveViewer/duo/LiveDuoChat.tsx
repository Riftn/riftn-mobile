/**
 * One live's chat and buttons in the side by side room. Both stay mounted, so
 * moving between them never loads anything again.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { MessageMenuHost, useMessageMenu } from "../../Chat/MessageMenuHost";
import DeleteMessageSheet, { resolveDelete, type DeleteRequest } from "../../DM/DeleteMessageSheet";
import type { ReactionType } from "../../LiveProducer/ReactionOverlay";
import GiftModal, { recordGiftWithRetry } from "../../Tip/GiftModal";
import GlassTipSheet from "../../Tip/GlassTipSheet";
import RiftTipCreditSheet from "../../Tip/RiftTipCreditSheet";
import { openMessageReport } from "../../common/MessageReportHost";
import HoldSheet, { HOLD_LIFT_TIMING, HOLD_SETTLE_TIMING, type HoldTile } from "../../ui/HoldSheet";
import type { TranslateToggle } from "../../ui/TranslateButton";
import LiveChatFlyer from "../LiveChatFlyer";
import LiveViewerActionBar from "../LiveViewerActionBar";
import LiveViewerChat, { colorForUser, type ChatActivity, type ChatHoldLayout } from "../LiveViewerChat";
import { tierFromAmount } from "../../../config/gift-tiers";
import { IOS_TOKEN_STORE, usePurchaseOfferVisible } from "../../../config/storefront";
import { useAuthActions, useAuthState, useUser } from "../../../context/AuthContext";
import { useWebSocket } from "../../../context/WebSocketContext";
import { useAppTokensEnabled } from "../../../hooks/useAppTokens";
import { useEngagementWeight } from "../../../hooks/useEngagementWeight";
import { useLiveChat } from "../../../hooks/useLiveChat";
import { useLivePostReactions } from "../../../hooks/useLivePostReactions";
import type { ReactionFlow } from "../../../hooks/useReactions";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../../hooks/useRiftTipCredits";
import { useStreamDetails } from "../../../hooks/useStreamDetails";
import { toastError } from "../../../libs";
import { copyToClipboard } from "../../../libs/clipboard.utils";
import { chatLineFor } from "../../../libs/live-chat-line";
import { liveHost } from "../../../libs/live-duo";
import type { DuoBox } from "../../../libs/live-duo-layout";
import { bumpLiveLikes, setLiveLikes } from "../../../libs/live-like-count";
import { LIVE_HOLD_REACTIONS, STRIP_TO_POST_REACTION } from "../../../libs/live-reaction-picker";
import { getAvatarUrl, shareProfile } from "../../../libs/misc";
import { personName, someone } from "../../../libs/person-name";
import { hideLineForMe, useHiddenLines } from "../../../libs/public-chat-hidden";
import { playSentGift } from "../../../libs/sent-gifts";
import { withLiveShareRef } from "../../../libs/shareRef";
import { ShareLinks } from "../../../navigation/linking.config";
import { LivestreamEvents } from "../../../services/enums/livestream.enum";
import type { LiveStreamEntity } from "../../../services/live.service";

/** The room hears at most one of your reactions every 350 ms, six taps in it. */
const SEND_GAP_MS = 350;
const MAX_TAPS = 6;

type HeldLine = { activity: ChatActivity; translate?: TranslateToggle; layout: ChatHoldLayout | null };

interface Props {
  stream: LiveStreamEntity;
  /** This is the chat on show. */
  active: boolean;
  box: DuoBox;
  viewportHeight: number;
  reactions: ReactionFlow;
}

function LiveDuoChat({ stream, active, box, viewportHeight, reactions }: Props) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const streamId = stream._id as string;
  const tokenId = Number(stream.tokenId);
  const creator = String(stream.address || "");
  const user = useUser();
  const me = String(user?.walletAddress || user?.address || "").toLowerCase();
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const { on, emitAuthed } = useWebSocket();

  /* The room. */
  const liveChat = useLiveChat(`stream:${tokenId}`, { requireRoom: true });
  const hidden = useHiddenLines(me);
  const lines = useMemo(
    () => liveChat.messages.filter((m) => !hidden.has(m._id)).map((m) => chatLineFor(m) as ChatActivity),
    [liveChat.messages, hidden],
  );
  // The list of lives says nothing about its chat; the live itself does.
  const { streamEntity: details } = useStreamDetails(streamId, false);
  const settings = ((details ?? stream) as { settings?: { chat?: { enabled?: boolean }; enableChat?: boolean } }).settings;
  const [chatEnabled, setChatEnabled] = useState<boolean | null>(null);
  const chatOn = chatEnabled ?? settings?.chat?.enabled ?? settings?.enableChat ?? true;
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const left = liveChat.mutedUntil ? liveChat.mutedUntil - Date.now() : 0;
    setMuted(left > 0);
    if (left <= 0) return;
    const id = setTimeout(() => setMuted(false), left);
    return () => clearTimeout(id);
  }, [liveChat.mutedUntil]);
  const canSend = !!isSignedIn && !liveChat.isBanned && !muted;
  const canReply = canSend && !!liveChat.connected;

  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string; content: string } | null>(null);
  const replyToLine = useCallback((activity: ChatActivity) => {
    if (!activity.id) return;
    setReplyingTo({
      id: activity.id,
      name: activity.user?.displayName || activity.user?.username || activity.meta?.username || "",
      content: activity.meta?.gifUrl ? "GIF" : String(activity.meta?.content || ""),
    });
  }, []);
  const send = useCallback(async (content: string) => {
    if (!canSend || !content.trim()) return false;
    const target = replyingTo;
    setReplyingTo(null);
    const ok = await liveChat.sendMessage({ content: content.trim(), messageType: "text", ...(target ? { replyTo: target.id } : {}) });
    if (!ok && target) setReplyingTo((current) => current ?? target);
    return ok;
  }, [canSend, liveChat, replyingTo]);
  const sendGif = useCallback((url: string) => {
    if (canSend && url) void liveChat.sendMessage({ content: url, messageType: "gif", media: [{ url, type: "gif" }] });
  }, [canSend, liveChat]);

  /* Hearts: up at once here, then to the room and the post. */
  const weight = useEngagementWeight();
  const post = useLivePostReactions({
    tokenId,
    userAddress: me || undefined,
    requireAuth,
    onError: () => toastError(t("feedCard.reactionFailed")),
  });
  useEffect(() => {
    const offs = [
      on(LivestreamEvents.StreamReaction, (data: any) => {
        if (data?.streamId !== streamId) return;
        if (data.likeCount != null) setLiveLikes(streamId, data.likeCount);
        if (!data.isOwnReaction && data.reactionType) reactions.add(data.reactionType, data.weight, Math.floor(Number(data.taps)) || 1);
      }),
      on(LivestreamEvents.SettingsUpdate, (data: any) => {
        const enabled = data?.settings?.chat?.enabled ?? data?.settings?.enableChat;
        if (data?.streamId === streamId && typeof enabled === "boolean") setChatEnabled(enabled);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [on, streamId, reactions]);
  const unsent = useRef<{ type: ReactionType; taps: number; timer: ReturnType<typeof setTimeout> | null; at: number }>({ type: "HEART", taps: 0, timer: null, at: 0 });
  useEffect(() => {
    const waiting = unsent.current;
    return () => { if (waiting.timer) clearTimeout(waiting.timer); };
  }, []);
  const tellRoom = useCallback((type: ReactionType) => {
    const waiting = unsent.current;
    const flush = () => {
      if (waiting.timer) clearTimeout(waiting.timer);
      waiting.timer = null;
      const taps = Math.min(MAX_TAPS, waiting.taps);
      waiting.taps = 0;
      if (!taps) return;
      waiting.at = Date.now();
      emitAuthed(LivestreamEvents.StreamReaction, { streamId, reactionType: waiting.type, taps });
    };
    if (waiting.type !== type) flush();
    waiting.type = type;
    waiting.taps += 1;
    const wait = SEND_GAP_MS - (Date.now() - waiting.at);
    if (wait <= 0) flush();
    else if (!waiting.timer) waiting.timer = setTimeout(flush, wait);
  }, [emitAuthed, streamId]);
  const react = useCallback((type: ReactionType) => {
    requireAuth(() => {
      reactions.launch(type, weight);
      bumpLiveLikes(streamId, weight);
      tellRoom(type);
    });
    const kind = STRIP_TO_POST_REACTION[type];
    // react() toggles, so the one already on would come off.
    if (kind && post.myReaction !== kind) post.react(kind);
  }, [post, reactions, requireAuth, streamId, tellRoom, weight]);
  const like = useCallback(() => {
    requireAuth(() => {
      reactions.launch("HEART", weight);
      bumpLiveLikes(streamId, weight);
      tellRoom("HEART");
    });
    if (!post.isLiked) post.react("love");
  }, [post, reactions, requireAuth, streamId, tellRoom, weight]);
  const unlike = useCallback(() => { if (post.myReaction) post.react(post.myReaction); }, [post]);

  const host = liveHost(stream);
  const share = useCallback(async () => {
    const url = withLiveShareRef(ShareLinks.stream(tokenId, (stream as { articleSlug?: string }).articleSlug), true);
    const name = personName({ displayName: host?.displayName, username: host?.username });
    await shareProfile(url, `${t("live.shareLive", { name, title: stream.title || "" })}\n${url}`, "live");
  }, [host, stream, t, tokenId]);

  /* Tips: the same three doors as the live's own page. */
  const [giftOpen, setGiftOpen] = useState(false);
  const closeGift = useCallback(() => setGiftOpen(false), []);
  const tokensOn = useAppTokensEnabled();
  const creditTips = !usePurchaseOfferVisible() && RIFT_TIP_PURCHASES_AVAILABLE;
  const hostName = host?.displayName || host?.username || undefined;
  const tipSheet = IOS_TOKEN_STORE || tokensOn ? (giftOpen ? (
    <GlassTipSheet
      visible
      onClose={closeGift}
      toAddress={creator}
      tokenId={tokenId}
      recipientName={hostName}
      tipContext="content"
      giftTiers
      onSuccess={(amount, _hash, paid) => {
        playSentGift({ amount: paid?.giftAmount ?? amount, selectedTier: paid?.selectedTier, message: paid?.message }, creator);
        if (!paid?.receipt) return;
        recordGiftWithRetry(streamId, {
          address: me,
          amount,
          message: paid.message,
          voice: paid.voice,
          recipient: creator,
          selectedTier: paid.selectedTier ?? tierFromAmount(amount).name,
          tokenAddress: "app-dhb",
          tokenId,
          transactionHash: paid.receipt,
          timestamp: Date.now(),
        });
      }}
    />
  ) : null) : creditTips ? (giftOpen ? (
    <RiftTipCreditSheet visible onClose={closeGift} target={{ to: creator, tokenId, name: hostName }} />
  ) : null) : (
    <GiftModal open={giftOpen} onOpenChange={setGiftOpen} tokenId={tokenId} toAddress={creator} stream={stream}
      onSent={({ amount, message, selectedTier }) => playSentGift({ amount, message, selectedTier }, creator)} />
  );

  /* A held line. */
  const menu = useMessageMenu<HeldLine>();
  const [holding, setHolding] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (later.current) clearTimeout(later.current); }, []);
  const hold = useCallback((activity: ChatActivity, translate?: TranslateToggle, layout?: ChatHoldLayout) => {
    if (activity.id || translate) menu.open({ activity, translate, layout: layout ?? null });
  }, [menu]);
  const lift = useSharedValue(0);
  const liftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  const onLift = useCallback((px: number) => { lift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING); }, [lift]);
  const renderMenu = (held: HeldLine | null, close: () => void) => {
    const afterClose = (next: () => void) => {
      close();
      if (later.current) clearTimeout(later.current);
      if (Platform.OS === "android") next();
      else later.current = setTimeout(next, 350);
    };
    const tiles: HoldTile[] = [];
    const id = held?.activity.id;
    const address = String(held?.activity.user?.address || held?.activity.address || "").toLowerCase();
    const name = held?.activity.user?.displayName || held?.activity.user?.username || held?.activity.meta?.username || "";
    const gif = !!held?.activity.meta?.gifUrl;
    const text = String(held?.activity.meta?.content || "");
    if (held) {
      if (canReply && id) tiles.push({ key: "reply", icon: "Reply", prime: true, label: t("liveChat.reply"), onPress: () => { replyToLine(held.activity); close(); } });
      if (text && !gif) tiles.push({ key: "copy", icon: "Copy", label: t("common.copy"), onPress: () => { copyToClipboard(text); close(); } });
      if (held.translate) {
        const { isTranslated, toggle } = held.translate;
        tiles.push({
          key: "translate", icon: isTranslated ? "RotateCcw" : "Languages",
          label: isTranslated ? t("common.showOriginal") : t("common.translate"),
          onPress: () => { close(); toggle(); },
        });
      }
      if (isSignedIn && address && address !== me) tiles.push({
        key: "report", icon: "Flag", label: t("postOptions.report"), destructive: true, secondary: true,
        onPress: () => afterClose(() => openMessageReport({ userId: address, userName: name || undefined, where: "Live stream chat", messageId: id, text })),
      });
      if (isSignedIn && id) tiles.push({
        key: "delete", icon: "Trash2", label: t("common.delete"), destructive: true, secondary: true,
        onPress: () => afterClose(() => setDeleteRequest(resolveDelete({
          count: 1,
          canDeleteForEveryone: address === me,
          onDelete: (scope) => {
            if (scope === "everyone" && address === me) liveChat.deleteMessage(id);
            else hideLineForMe(me, id);
          },
        }))),
      });
    }
    const reacted = (emoji: string) => !!me && !!id
      && (liveChat.messages.find((m) => m._id === id)?.reactions?.[emoji] ?? []).some((a) => a?.toLowerCase() === me);
    return (
      <HoldSheet
        preview={{ sender: name || someone(), text: gif ? "GIF" : text }}
        inline={Platform.OS === "android"}
        keyboardInset="auto"
        visible={!!held}
        layout={held?.layout ?? null}
        onClose={close}
        reactions={canReply && id ? LIVE_HOLD_REACTIONS.map((emoji) => ({ key: emoji, emoji, selected: reacted(emoji) })) : null}
        onReaction={(emoji) => {
          if (!id) return;
          if (reacted(emoji)) liveChat.removeReaction(id, emoji);
          else liveChat.addReaction(id, emoji);
          close();
        }}
        tiles={tiles}
        scrollActions
        onLift={onLift}
      />
    );
  };

  const shown = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(active ? 1 : 0, { duration: reduceMotion ? 0 : 180, easing: Easing.bezier(0.45, 0, 0.1, 1) });
  }, [active, reduceMotion, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  const myName: string = user?.displayName || user?.username || "";

  return (
    <>
      <Animated.View
        testID="live-duo-chat"
        pointerEvents={active ? "box-none" : "none"}
        accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}
        style={[styles.panel, { left: box.x, top: box.y, width: box.w, height: box.h }, fade]}
      >
        <Animated.View style={[styles.lines, liftStyle]} pointerEvents="box-none">
          <LiveViewerChat fillPanel activities={lines} onHold={hold} onReply={canReply ? replyToLine : undefined} holding={holding} myAddress={me} />
        </Animated.View>
        <LiveViewerActionBar
          draftScope={`stream:stream:${tokenId}:composer`}
          viewportHeight={viewportHeight}
          canSend={canSend}
          blockedReason={liveChat.isBanned ? "banned" : muted ? "timedOut" : null}
          chatEnabled={chatOn}
          isLive
          isEnded={false}
          isScheduled={false}
          onSendMessage={send}
          onSendGif={sendGif}
          replyingTo={replyingTo}
          onCancelReply={() => setReplyingTo(null)}
          onReact={react}
          postHeart
          onLike={like}
          onUnlike={unlike}
          onShare={() => void share()}
          onGiftPress={() => requireAuth(() => setGiftOpen(true))}
          likeCount={post.likeCount}
          isLiked={post.isLiked}
          actionsDisabled={!isSignedIn}
        />
      </Animated.View>
      {active && myName ? (
        <LiveChatFlyer name={myName} nameColor={colorForUser(myName)} avatarUri={getAvatarUrl(user?.avatarImageUrl) || undefined} />
      ) : null}
      <MessageMenuHost menu={menu} onVisibilityChange={Platform.OS === "android" ? undefined : setHolding}>{renderMenu}</MessageMenuHost>
      <DeleteMessageSheet request={deleteRequest} onClose={() => setDeleteRequest(null)} />
      {tipSheet}
    </>
  );
}

export default memo(LiveDuoChat);

const styles = StyleSheet.create({
  panel: { position: "absolute" },
  lines: { flex: 1, minHeight: 0 },
});
